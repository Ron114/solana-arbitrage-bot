const axios = require("axios")
const bot = require("../master/botbackend")
const trade = require('../lib/lib.web3')
const config = require("../config/index.js")
const WebSocket = require('ws');
const database = require("../lib/database.js")
const tokenAnalytics = require('../lib/token.analytics.js');
const redis = require("../master/redis.js");

function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}


exports.notificatioOfTelegram = ({ mintAddress, profit, buyPrice, sellPrice }) => {
    const notification = `
📊 Trade Result

📌 Mint Address: ${mintAddress}

💵 Buy Price: ${buyPrice} SOL
💸 Sell Price: ${sellPrice} SOL
💰 Profit: ${profit} %

✅ Trade Completed
`;

    // bot.sendMessage(
    //     8286692548,
    //     notification
    // );
}


exports.isNotScamWithHolders = async ({ mintAddress, bondingCurveAddress }) => {
    try {
        const data = await axios.get(`https://datapi.jup.ag/v1/holders/${mintAddress}`,
            {
                headers: {
                    "User-Agent": "Thunder Client (https://www.thunderclient.com)"
                }
            }
        )

        holders = data.data.holders
        const totalAmount = holders.reduce((acc, holder) => acc + holder.amount, 0);

        console.log("total => ", totalAmount)

        const bondingCurveHolder = holders.find(holder => holder.address === bondingCurveAddress);
        const bondingCurveBalance = bondingCurveHolder ? bondingCurveHolder.amount : 0;

        const bondingCurvePercentage = (bondingCurveBalance / totalAmount) * 100;
        console.log(`Bonding Curve Holder Balance123: ${bondingCurveBalance}`);
        console.log(`Bonding Curve Holder Percentage123: ${bondingCurvePercentage.toFixed(2)}%`);

        let maxPercentage = 0
        for (let i = 0; i < holders.length; i++) {
            const holder = holders[i];
            if (holder.address === bondingCurveAddress) continue; // Skip bonding curve address
            const percentage = (holder.amount / totalAmount) * 100;
            console.log(`Holder ${i + 1}: ${holder.address}, Balance: ${holder.amount}, Percentage: ${percentage.toFixed(2)}%`);
            if (percentage > maxPercentage) {
                maxPercentage = percentage.toFixed(2);
            }
        }

        console.log("Max Percentage: ", maxPercentage)
        return maxPercentage
    } catch (error) {
        console.error("isNotScamWithHolders Error => ", error.response?.data || error.message)
    }
}

exports.subscribeTokenPrice = async (mintAddress, poolInfo) => {
    // Create WebSocket connection
    const JUPITER_WS_URL = 'wss://trench-stream.jup.ag/ws';
    let lastTimestamp = null;
    console.log(`📡 Connecting to: ${JUPITER_WS_URL}\n`);

    const amount = config.buyAmount
    const redis_isPurchased = await redis.get("isPurchased")
    let isPurchased = redis_isPurchased == "true" ? true : redis_isPurchased == "false" ? false : undefined
    let isTimeOut = false
    let sellPrice = 0
    let buyPrice = 0
    let currentPrice = 0
    let counter = 0
    const ws = new WebSocket(JUPITER_WS_URL, {
        headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'Accept': '*/*',
            'Accept-Language': 'en-US,en;q=0.9',
            'Cache-Control': 'no-cache',
            'Origin': 'https://jup.ag',
            'Pragma': 'no-cache',
            'Sec-WebSocket-Extensions': 'permessage-deflate; client_max_window_bits',
            'Sec-WebSocket-Version': '13'
        }
    });

    let timeout;

    function resetTimeout() {
        if (timeout) clearTimeout(timeout);

        // If no message within 1 minute → close
        timeout = setTimeout(() => {
            console.log("⏳ No messages for 1 minute. Closing WebSocket...");
            isTimeOut = true
            ws.close();
        }, 60 * 1000);
    }


    ws.on('open', () => {
        console.log('✅ Price Monitoring WebSocket  connection established!');
        const priceSubscription = {
            type: 'subscribe:prices',
            assets: [
                mintAddress,
            ]
        };

        ws.send(JSON.stringify(priceSubscription));
        resetTimeout()
    });

    ws.on('message', async (data) => {
        try {

            counter++;
            console.log("Counter => ", counter)
            const message = JSON.parse(data.toString());
            const currentTimestamp = Date.now();
            currentPrice = Number(message.data?.[0]?.price)


            if (lastTimestamp !== null) {
                const intervalMs = currentTimestamp - lastTimestamp;
                console.log(`Interval since last message: ${intervalMs} ms`);
            }

            lastTimestamp = currentTimestamp;
            if (counter == 2) {
                buyPrice = currentPrice

                database.updateHistory({
                    pubKey: "mypubKey",
                    mint: mintAddress,
                    liquidity: poolInfo.balanceSol,
                    solAmount: amount,
                    sellPrice: sellPrice,
                    buyPrice: buyPrice
                })

            }

            const profit = ((currentPrice - buyPrice) * 100 / buyPrice).toFixed(2)
            console.log("-----------------------------")
            console.log("Mint Address: ", mintAddress)
            console.log("Buy Price => ", buyPrice)
            console.log('sell price => ', currentPrice)
            console.log('profit => ', profit, '%')
            console.log("is Purchased", isPurchased)

            // if (profit > 20 && buyPrice != 0 && isPurchased == true) {
            if (profit > 20 && buyPrice != 0) {
                if (config.backTest == false) {
                    await redis.set("isPurchased", "false")
                    trade.sellToken({ mint: mintAddress })
                }
                else if (config.backTest == true) {
                    await redis.set("isPurchased", "false")
                    await sleep(400)
                }

                sellPrice = currentPrice

                console.log("🔴  token Selling cause 1.8 ...", sellPrice)

                database.updateHistory({
                    pubKey: "mypubKey",
                    mint: mintAddress,
                    liquidity: poolInfo.balanceSol,
                    solAmount: amount,
                    sellPrice: sellPrice,
                    buyPrice: buyPrice
                })

                this.notificatioOfTelegram({
                    mintAddress: mintAddress,
                    profit: ((sellPrice - buyPrice) * 100 / buyPrice).toFixed(2),
                    buyPrice: buyPrice,
                    sellPrice: sellPrice
                })
                ws.close()
            }



            // if (profit < -20 && buyPrice != 0 && isPurchased == true) {
            if (profit < -20 && buyPrice != 0) {
                if (config.backTest == false) {
                    await redis.set("isPurchased", "false")
                    trade.sellToken({ mint: mintAddress })
                }
                else if (config.backTest == true) {
                    await redis.set("isPurchased", "false")
                    await sleep(400)
                }

                sellPrice = currentPrice

                console.log("🔴  token Selling cause 1.8 ...", sellPrice)

                database.updateHistory({
                    pubKey: "mypubKey",
                    mint: mintAddress,
                    liquidity: poolInfo.balanceSol,
                    solAmount: amount,
                    sellPrice: sellPrice,
                    buyPrice: buyPrice
                })

                this.notificatioOfTelegram({
                    mintAddress: mintAddress,
                    profit: ((sellPrice - buyPrice) * 100 / buyPrice).toFixed(2),
                    buyPrice: buyPrice,
                    sellPrice: sellPrice
                })
                ws.close()
            }


            resetTimeout()
        } catch (error) {
            console.log("Token Price monitoring Error =>>>>>>>>>>>>>>", error.response?.data || error.message)
        }
    });

    ws.on("close", async () => {
        console.log("TIME OUT => ", isTimeOut)
        const redis_isPurchased = await redis.get("isPurchased")
        let isPurchased = redis_isPurchased == "true" ? true : redis_isPurchased == "false" ? false : undefined

        // if (isTimeOut == true && isPurchased == true) {
        if (isTimeOut == true) {
            console.log("🔴 token Selling with Websocket Closing ...")
            if (config.backTest == false) {
                await redis.set("isPurchased", "false")
                trade.sellToken({ mint: mintAddress })
            } else {
                await redis.set("isPurchased", "false")
                await sleep(400)
            }
            sellPrice = currentPrice
            this.notificatioOfTelegram({
                mintAddress: mintAddress,
                profit: ((0 - buyPrice) * 100 / buyPrice).toFixed(2),
                buyPrice: buyPrice,
                sellPrice: sellPrice
            })

            database.updateHistory({
                pubKey: "mypubKey",
                mint: mintAddress,
                liquidity: poolInfo.balanceSol,
                solAmount: amount,
                sellPrice: sellPrice,
                buyPrice: buyPrice
            })
        }
        clearTimeout(timeout);
        await redis.set("isPurchased", "false")
        console.log(`❌ Price feed closed for ${mintAddress} ${redis_isPurchased}`);
    });

    ws.on('error', (error) => {
        console.error('❌ WebSocket error:', error);
    });
    return ws; // return so we can close it later
}

exports.tokenVerify = async (tokenData, tokenWebSocket) => {
    try {
        const amount = config.buyAmount
        const mintAddress = tokenData.mint;
        const start = Date.now();

        try {
            const tokenHolders = await trade.getTokenHolders(mintAddress)
            await sleep(300) // waiting for liquidity to be added


            const poolInfo = await trade.getLiquidity(mintAddress)
            // database.saveLog(tokenData, mintAddress, poolInfo)


            const isSocial = await trade.isValidTwitter(tokenData)
            // if (isSocial.isValid == false) return 0
            if (poolInfo == undefined) return 0
            // if (poolInfo.balanceSol < 5) return 0
            // if (poolInfo.balanceSol < 2 * Number(tokenData.solAmount)) return 0
            // if (Number(tokenData.solAmount) < 2) return 0
            // if (tokenHolders !== 0) return 0

            let isPurchased = await redis.get("isPurchased");
            if (isPurchased == null) isPurchased = "false";
            console.log("is purchased => ", isPurchased)

            console.log("📌 New Token Detected.")


            // if (isPurchased == "true") {
            //     console.log("Can not buy token because already one token was bought")
            //     return 0
            // }

            console.log("==============================================")
            console.log("Token => ", mintAddress, " Holders:", tokenHolders)
            console.log("Token MintAddress => ", mintAddress)
            console.log("tokenData SolAmount => ", tokenData.solAmount)
            console.log("Pool Info => ", poolInfo)

            await redis.set("isPurchased", "true")

            // if (config.backTest == false && isPurchased == "false") {
            if (config.backTest == false) {
                console.log("🟢 Trying to buy with ", amount, " SOL")
                const priceWS = this.subscribeTokenPrice(mintAddress, poolInfo);


                const end = Date.now();
                console.log(`⏱ Get Liquidity Execution time: ${end - start} ms`);


                await trade.buyToken({ mint: mintAddress, solAmount: amount })
                // } else if (config.backTest == true && isPurchased == "false") {
            } else if (config.backTest == true) {
                console.log("🟢 Trying to buy with ", amount, " SOL")
                const priceWS = this.subscribeTokenPrice(mintAddress, poolInfo);
                await redis.set("isPurchased", "true")

                const end = Date.now();
                console.log(`⏱ Get Liquidity Execution time: ${end - start} ms`);

                await sleep(400)
            }



            const middle = Date.now()
            console.log("⏱ Data saving time => ", middle - start, " ms")

            const notification = `
🍌🐱 New Token Detected!

📌 Address: ${mintAddress}
💧 Liquidity: ${poolInfo.balanceSol}
📍 Pool Address :${poolInfo.poolAddress}
💰 Transaction: ${tokenData.signature}

🏷️ Name: ${tokenData.name}
💠 Symbol: $${tokenData.symbol}
📍 Social: ${isSocial.url}

`;


            // bot.sendMessage(
            //     8286692548,
            //     notification
            // );

            database.updateHistory({
                pubKey: "mypubKey",
                mint: mintAddress,
                holders: tokenHolders,
                liquidity: poolInfo.balanceSol,
                init_sol: tokenData.solAmount,
                solAmount: 0,
                sellPrice: 0,
                buyPrice: 0
            })
        } catch (error) {
            console.error("Error inside delayed fetch:", error);
        }
    } catch (error) {
        console.error("Error in tokenVerify:", error);
    }
};