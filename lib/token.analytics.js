const axios = require("axios")
exports.transaction_analytics = async (mintAddress) => {
    try {
        const response_tx = await axios.get(`https://datapi.jup.ag/v1/txs/${mintAddress}`,
            {
                headers: {
                    "User-Agent": "Thunder Client (https://www.thunderclient.com)"
                }
            }
        )

        const tx_data = response_tx.data.txs
        console.log("tx => ", tx_data)
        let positive = 0
        let negative = 0
        let tx_counter = 0

        tx_data.forEach(itm => {
            tx_counter++;

            if (itm.type == "buy") {
                positive += itm.usdVolume;
            } else if (itm.type == "sell") {
                negative = negative - itm.usdVolume;
            }
        });

        return {
            positive: positive,
            negative: negative,
            counter: tx_counter
        }
    } catch (error) {
        console.error(">> Trading Transaction Analytics Error => ", error.response?.data || error.message)
    }

}