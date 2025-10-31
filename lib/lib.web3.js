const {
  Connection,
  PublicKey,
  Keypair,
  Transaction,
  ComputeBudgetProgram,
  LAMPORTS_PER_SOL,
  VersionedTransaction
} = require('@solana/web3.js');
const { getAccount, getMint, getAssociatedTokenAddress } = require('@solana/spl-token');
const { ASSOCIATED_TOKEN_PROGRAM_ID, TOKEN_PROGRAM_ID, AccountLayout } = require("@solana/spl-token");
const { Wallet } = require("@project-serum/anchor");
const bs58 = require('bs58');
const config = require("../config/index")
const axios = require("axios")
const orders_model = require('../models/orders.model');
const encrypt = require("./encrypt")
const database = require("./database")

exports.connection = async () => {
  const newConnection = new Connection(config.RPC_URL, 'confirmed');
  return newConnection
}

exports.getTokenBalance = async (walletAddress, mintAddress) => {
  try {
    const connection = await this.connection();
    const walletPubkey = new PublicKey(walletAddress);
    const mintPubkey = new PublicKey(mintAddress);

    // Find all token accounts owned by the wallet for this mint
    const tokenAccounts = await connection.getTokenAccountsByOwner(walletPubkey, {
      mint: mintPubkey,
    });

    if (tokenAccounts.value.length === 0) {
      console.log("❌ No token account found for this mint.");
      return 0;
    }

    // Get balance from the first account (usually only one)
    const accountInfo = await connection.getTokenAccountBalance(
      tokenAccounts.value[0].pubkey
    );

    return accountInfo.value.uiAmount;

  } catch (err) {
    return 0
  }
}





exports.getTotalAssets = async (walletAddress) => {
  const connection = new Connection(config.RPC_URL, 'confirme');
  const result = {
    WBTC: await this.getTokenBalance(walletAddress, config.WBTC),
    WEther: await this.getTokenBalance(walletAddress, config.WEther),
    USDT: await this.getTokenBalance(walletAddress, config.USDT),
    USDC: await this.getTokenBalance(walletAddress, config.USDC),
    WrapSol: await this.getTokenBalance(walletAddress, config.WrapSol),
    Sol: Number(await connection.getBalance(new PublicKey(walletAddress))) / 1e9
  }

  console.log("result => ", result)
  return result
}

exports.loadwallet = async (PRIVATEKEY) => {
  const privateKey = PRIVATEKEY;
  if (!privateKey) {
    throw new Error('PRIVATE_KEY environment variable is not set');
  }
  const decodedKey = bs58.default.decode(privateKey);
  const keypair = Keypair.fromSecretKey(decodedKey);

  if (!keypair) {
    throw new Error('Failed to create Keypair from the provided private key');
  }

  const wallet = new Wallet(keypair);
  // Add the keypair to the wallet instance
  wallet.keypair = keypair;

  return wallet;
};


exports.loadPrivateKey = async (PRIVATEKEY) => {
  const privateKey = PRIVATEKEY;
  if (!privateKey) {
    throw new Error('PRIVATE_KEY environment variable is not set');
  }
  const decodedKey = bs58.default.decode(privateKey);
  const keypair = Keypair.fromSecretKey(decodedKey);

  if (!keypair) {
    throw new Error('Failed to create Keypair from the provided private key');
  }

  const wallet = new Wallet(keypair);
  // Add the keypair to the wallet instance
  wallet.keypair = keypair;

  return keypair;
};
exports.createTransaction = () => {
  const transaction = new Transaction();
  transaction.add(
    ComputeBudgetProgram.setComputeUnitLimit({
      units: 200000
    })
  );
  return transaction;
}

exports.getResponse = async (
  tokenA,
  tokenB,
  amount,
  slippageBps,
  anchorWallet
) => {
  const response = await axios.get(
    `https://quote-api.jup.ag/v6/quote?inputMint=${tokenA}&outputMint=${tokenB}&amount=${amount}&slippageBps=${slippageBps}`
  );
  const quoteResponse = response.data;
  const swapResponse = await axios.post(`https://quote-api.jup.ag/v6/swap`, {
    quoteResponse,
    userPublicKey: anchorWallet.publicKey.toString(),
    wrapAndUnwrapSol: true,
    dynamicComputeUnitLimit: true, // allow dynamic compute limit instead of max 1,400,000
    prioritizationFeeLamports: 200000, // or custom lamports: 1000
  });
  return swapResponse.data;
};

exports.executeTransaction = async (
  connection,
  swapTransaction,
  anchorWallet,
) => {
  try {
    if (!anchorWallet || !anchorWallet.keypair) {
      throw new Error('Invalid anchorWallet: keypair is undefined');
    }

    const swapTransactionBuf = Buffer.from(swapTransaction, "base64");
    const latestBlockHash = await connection.getLatestBlockhash();
    const transaction = VersionedTransaction.deserialize(swapTransactionBuf);

    transaction.sign([anchorWallet.keypair]);

    // Execute the transaction
    const rawTransaction = transaction.serialize();
    const txid = await connection.sendRawTransaction(rawTransaction, {
      skipPreflight: false,
      maxRetries: 5,
    });

    const signature = await connection.confirmTransaction({
      blockhash: latestBlockHash.blockhash,
      lastValidBlockHeight: latestBlockHash.lastValidBlockHeight,
      signature: txid,
    });

    return {
      confirm: true,
      signature: txid,
    };
  } catch (error) {
    console.log("Transaction error:", error);
    console.log("Transaction reconfirm after 10s!");
    await new Promise((resolve) => setTimeout(resolve, 10000));
    return {
      confirm: false,
      signature: "",
    };
  }
}

exports.getDecimal = async (tokenAddress) => {
  const connection = await this.connection();
  const mintAddress = new PublicKey(tokenAddress);
  try {
    const mintInfo = await getMint(connection, mintAddress);
    return mintInfo.decimals;
  } catch (error) {
    console.error("Error fetching token decimals:", error);
    return 0; // Return 0 or handle the error as needed
  }
}


exports.swapToken = async (
  privateKey,
  tokenA,
  tokenB,
  fixamount
) => {
  const anchorWallet = await this.loadwallet(privateKey);
  const connection = await this.connection();
  const decimal = await this.getDecimal(tokenA);
  let slippageBps = 50;
  const amount = Math.floor(fixamount * Math.pow(10, decimal));
  let success = false;
  console.log(`Swapping ${amount} of ${tokenA} for ${tokenB}...`);
  // Get Route for swap
  try {
    let confirm = false;
    let txid;
    const { swapTransaction } = await this.getResponse(
      tokenA,
      tokenB,
      amount,
      slippageBps,
      anchorWallet
    );
    // deserialize the transaction
    const result = await this.executeTransaction(
      connection,
      swapTransaction,
      anchorWallet
    );
    // console.log("result", result);
    console.log("🔴 Sold Transaction Confirming .......... ")
    confirm = result.confirm;
    txid = result.signature;
    success == true;
    console.log(`🔴 Sold Transaction https://solscan.io/tx/${txid}`);

    return txid
  } catch (error) {
    console.log("error", error);
    console.log("Retry");
    process.exit(1);
  }
}


exports.getOpenOrders = async () => {
  const orders = await orders_model.find({ isClosed: false });
  let text = "";
  if (orders.length > 0) {
    return orders
  } else {
    return false
  }
}



exports.checkSwapAmounts = async (txSignature, pubKey, tokenA, tokenB) => {
  try {
    const connection = new Connection(`${config.RPC_URL}`, 'confirmed');
    console.log("✅ Database was saving ..........")
    const tx = await connection.getParsedTransaction(txSignature, { maxSupportedTransactionVersion: 0 });
    if (!tx || !tx.meta) {
      console.log("Transaction not found or not parsed.");
      return;
    }

    const preTokenBalances = tx.meta.preTokenBalances || [];
    const postTokenBalances = tx.meta.postTokenBalances || [];
    let tokenA_Value = 0
    let tokenB_Value = 0
    for (let i = 0; i < preTokenBalances.length; i++)
      for (let j = 0; j < postTokenBalances.length; j++) {
        if (preTokenBalances[i].accountIndex === postTokenBalances[j].accountIndex) {
          const mint = preTokenBalances[i].mint;
          const value = preTokenBalances[i].uiTokenAmount.uiAmount - postTokenBalances[j].uiTokenAmount.uiAmount;
          if (mint === tokenA) {
            tokenA_Value = Math.abs(value);
          } else if (mint === tokenB) {
            tokenB_Value = Math.abs(value);
          }
        }
      }


    await database.transactionHistory({
      action: tokenA === 'So11111111111111111111111111111111111111112' ? "buy" : "sell",
      pubKey: pubKey,
      mint: tokenA === 'So11111111111111111111111111111111111111112' ? tokenB : tokenA,
      solAmount: tokenA === "So11111111111111111111111111111111111111112" ? tokenA_Value : tokenB_Value,
      tokenAmount: tokenA === "So11111111111111111111111111111111111111112" ? tokenB_Value : tokenA_Value,
      pool: "pump"
    })

    console.log("✅ Database was saved")
  } catch (err) {
    console.log(">>Error: checkSwapAmounts >> ", err);
  }
  // For most swaps, index 0 is the sender, 1 is the receiver.
}


exports.calculateProfitLoss = ({ entryPrice, markPrice, position, deposite, tokenAmount }) => {
  let pnl
  if (position === "long") {
    pnl = (markPrice - entryPrice) * tokenAmount
  } else if (position === "short") {
    pnl = (entryPrice - markPrice) * deposite
  }
  return pnl
}




exports.buyToken = async ({ mint, solAmount }) => {
  try {
    const signerKeyPair = Keypair.fromSecretKey(bs58.default.decode(encrypt.decryptAESGCM(config.PRIVATEKEY)));
    const pubKey = signerKeyPair.publicKey.toString();

    const RPC_ENDPOINT = config.RPC_URL;
    const web3Connection = new Connection(
      RPC_ENDPOINT,
      'confirmed',
    );

    const response = await fetch(`https://pumpportal.fun/api/trade-local`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        "publicKey": pubKey,  // Your wallet public key
        "action": "buy",                 // "buy" or "sell"
        "mint": mint,         // contract address of the token you want to trade
        "denominatedInSol": "true",     // "true" if amount is amount of SOL, "false" if amount is number of tokens
        "amount": solAmount,                  // amount of SOL or tokens
        "slippage": config.slippage,                   // percent slippage allowed
        "priorityFee": 0.00001,          // priority fee
        "pool": "pump"                   // exchange to trade on. "pump" or "raydium"
      })
    });

    if (response.status === 200) { // successfully generated transaction
      const data = await response.arrayBuffer();
      const tx = VersionedTransaction.deserialize(new Uint8Array(data));
      tx.sign([signerKeyPair]);
      const signature = await web3Connection.sendTransaction(tx)
      console.log("🟢 Buy Transaction Confirming .......... ", mint)
      const confirmation = await web3Connection.confirmTransaction(signature)

      if (confirmation?.value?.err) {
        const errLogs = confirmation.value.logs || [];
        if (errLogs.some(log => log.includes("BondingCurveComplete"))) {
          console.log("❌ Bonding curve completed. Liquidity moved to Raydium.");
          return 0;
        }
      }
      console.log("🟢 Bought Transaction: https://solscan.io/tx/" + signature);

      await this.checkSwapAmounts(signature, pubKey, "So11111111111111111111111111111111111111112", mint)
    } else {

      if (response.statusText.some(log => log.includes("TooMuchSolRequired"))) {
        console.log("❌ Sol balance is not enough.");
      } else {
        console.log(response.statusText); // log error
      }
    }
  } catch (error) {
    console.log(">> ERROR: buyToken >> ");
    if (error.toString().includes("TooMuchSolRequired")) {
      console.log("❌ Sol balance or slippage is not enough.");
    } else {
      console.log("⚠️ Unexpected error:", error.message || error);
    }
  }
}


exports.sellToken = async ({ mint }) => {
  try {
    const signerKeyPair = Keypair.fromSecretKey(bs58.default.decode(encrypt.decryptAESGCM(config.PRIVATEKEY)));
    const pubKey = signerKeyPair.publicKey.toString();

    const RPC_ENDPOINT = config.RPC_URL;
    const web3Connection = new Connection(
      RPC_ENDPOINT,
      'confirmed',
    );


    const amount = Number(await this.getTokenBalance(pubKey, mint))
    const tokenAmount = amount;

    if (tokenAmount === 0) {
      console.log("⚠️ No tokens to sell for mint:", mint);
      return;
    }

    const response = await fetch(`https://pumpportal.fun/api/trade-local`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        "publicKey": pubKey,  // Your wallet public key
        "action": "sell",                 // "buy" or "sell"
        "mint": mint,         // contract address of the token you want to trade
        "denominatedInSol": "false",     // "true" if amount is amount of SOL, "false" if amount is number of tokens
        "amount": tokenAmount,                  // amount of SOL or tokens
        "slippage": config.slippage,                   // percent slippage allowed
        "priorityFee": 0.00001,          // priority fee
        "pool": "pump"                   // exchange to trade on. "pump" or "raydium"
      })
    });

    if (response.status === 200) { // successfully generated transaction
      const data = await response.arrayBuffer();
      const tx = VersionedTransaction.deserialize(new Uint8Array(data));
      tx.sign([signerKeyPair]);
      const signature = await web3Connection.sendTransaction(tx)
      const confirmation = await web3Connection.confirmTransaction(signature)
      console.log("🔴 Sold Transaction Confirming .......... ")
      if (confirmation?.value?.err) {
        const errLogs = confirmation.value.logs || [];
        if (errLogs.some(log => log.includes("BondingCurveComplete"))) {
          console.log("❌ Bonding curve completed. Liquidity moved to Raydium.");
          return 0;
        }
      }

      console.log("🔴 Sold Transaction: https://solscan.io/tx/" + signature);

      // await this.checkSwapAmounts(signature, pubKey, mint, "So11111111111111111111111111111111111111112")
    } else {
      console.log(response.statusText); // log error
    }
  } catch (err) {
    console.log(">> ERROR: sellToken >> ", err);
    if (err.includes("BondingCurveComplete")) {
      const signerKeyPair = Keypair.fromSecretKey(bs58.default.decode(encrypt.decryptAESGCM(config.PRIVATEKEY)));
      const pubKey = signerKeyPair.publicKey.toString();
      const amount = Number(await this.getTokenBalance(pubKey, mint))
      this.swapToken(encrypt.decryptAESGCM(config.PRIVATEKEY), mint, config.WrapSol, amount)
    }
  }
}


exports.getBalanceForAccount = async (account, mintAddress, connection) => {
  try {
    const walletPublicKey = new PublicKey(account);
    const mintPubKey = new PublicKey(mintAddress);

    // allowOwnerOffCurve = true
    const ata = await getAssociatedTokenAddress(
      mintPubKey,
      walletPublicKey,
    /* allowOwnerOffCurve */ true
    );

    const accountInfo = await getAccount(connection, ata);
    const mintInfo = await getMint(connection, mintPubKey);

    const balance = Number(accountInfo.amount) / Math.pow(10, mintInfo.decimals);
    return balance
  } catch (error) {
    return false
  }
}


exports.getAccountOwner = async (poolAddress) => {
  try {
    const connection = new Connection(config.RPC_URL, 'confirmed');
    const pubkey = new PublicKey(poolAddress);

    const accountInfo = await connection.getAccountInfo(pubkey);

    if (!accountInfo) {
      console.log('Account not found');
      return;
    }

    return accountInfo.owner.toBase58();
  } catch (error) {
    console.log('Error fetching account owner:', error);
  }
}

exports.getLiquidity = async (mintAddress) => {
  try {
    const newConnection = new Connection(config.RPC_URL, 'confirmed');

    const PUMP_FUN_PROGRAM = new PublicKey(config.PUMPFUN_PROGRAMID);

    const mint_account = new PublicKey(mintAddress).toBytes()

    const [bondingCurve] = PublicKey.findProgramAddressSync([Buffer.from("bonding-curve"),
      mint_account], PUMP_FUN_PROGRAM);

    // getBalance returns lamports (1 SOL = 1,000,000,000 lamports)
    const balanceLamports = await newConnection.getBalance(bondingCurve);
    const balanceSol = balanceLamports / LAMPORTS_PER_SOL;
    // console.log("Bonding curve => ", bondingCurve.toBase58())
    // console.log("Balance => ", balanceSol)

    return {
      poolAddress: bondingCurve.toBase58(),
      balanceSol: balanceSol
    }
  } catch (err) {
    // console.log("error in getLiquidity => ", err);
  }
}



exports.isValidTwitter = async (tokenData) => {
  try {

    const socialUri = tokenData.uri

    if (socialUri == undefined) return { isValid: false }

    const twitterUrl = await axios.get(socialUri, {
      headers: {
        'Accept': '*/*',
        'User-Agent': 'Thunder Client (https://www.thunderclient.com)'
      }
    })

    const url = twitterUrl.data.twitter

    if (url == undefined) return { isValid: false }
    const parsedUrl = new URL(url);

    // Ensure the host is x.com or twitter.com
    const validHosts = ['x.com', 'twitter.com'];
    if (!validHosts.includes(parsedUrl.hostname)) {
      return {
        isValid: false
      };
    }

    return {
      isValid: true,
      url: url
    }
  } catch (e) {
    console.log('Invalid URL:', e.message);
    return false;
  }

}



exports.getTokenBalance = async (walletAddress, mintAddress) => {
  const connection = await this.connection();
  const walletPubkey = new PublicKey(walletAddress);
  const mintPubkey = new PublicKey(mintAddress);

  const tokenAccounts = await connection.getTokenAccountsByOwner(walletPubkey, {
    mint: mintPubkey,
  });
  // Get balance from the first account (usually only one)
  const accountInfo = await connection.getTokenAccountBalance(
    tokenAccounts.value[0].pubkey
  );

  return accountInfo.value.uiAmount;
}

exports.getTotalSupply = async (mintAddress) => {
  const connection = await this.connection();
  const mintPubkey = new PublicKey(mintAddress);

  // Fetch mint info
  const mintInfo = await getMint(connection, mintPubkey);

  // Convert total supply from raw units to human-readable amount
  const decimals = mintInfo.decimals;
  const supplyRaw = mintInfo.supply; // BigInt
  const supply = Number(supplyRaw) / Math.pow(10, decimals);

  return { supply, supplyRaw: supplyRaw.toString(), decimals };
}

exports.getTokenHolders = async (tokenMintAddress) => {
  try {
    const connection = await this.connection();
    const tokenMintPubkey = new PublicKey(tokenMintAddress);

    const tokenAccounts = await connection.getProgramAccounts(TOKEN_PROGRAM_ID, {
      filters: [
        {
          dataSize: 165, // Size of a token account
        },
        {
          memcmp: {
            offset: 0, // Location of the mint address in the token account
            bytes: tokenMintPubkey.toBase58(),
          },
        },
      ],
    });

    const totalSupply = (await this.getTotalSupply(tokenMintAddress)).supply
    const holders = await Promise.all(
      tokenAccounts.map(async ({ pubkey, account }) => {
        // Decode SPL token account data
        const data = AccountLayout.decode(account.data);
        const owner = new PublicKey(data.owner).toBase58();

        // Balance
        const balanceInfo = await connection.getTokenAccountBalance(pubkey);
        const balance = balanceInfo.value.uiAmount;

        return {
          tokenAccount: pubkey.toBase58(),
          owner,
          balance,
          rate: Number((balance * 100 / totalSupply).toFixed(3))
        };
      })
    );

    const realTokenHolders = holders.filter(h => h.balance > 0);
    return Number(realTokenHolders.length)
  } catch (err) {
    console.log("Error in getTokenHolders => ", err)
  }
}
