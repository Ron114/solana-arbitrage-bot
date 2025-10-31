const { web3 } = require("@project-serum/anchor");
const botUsersModel = require("../models/botusers.model.js");
const orders_model = require("../models/orders.model.js");
const wallets_model = require('../models/wallets.model');
const { USDC, USDT, WrapSol, WEther, WBTC, backTest, PRIVATEKEY } = require("../config/index");
const pumpPortal = require("./websocket.js")
const encrypt = require("../lib/encrypt.js");
const redis = require("./redis.js");
const { createJitoTipTransaction } = require("jito-bundle-jitotip")
const {connection} = require('../lib/lib.web3.js')


module.exports = async () => {
  const fastify = require("fastify")();
  const chalk = require('chalk');
  const bot = require("./botbackend")
  const mongoose = require("./mongoose")
  const axios = require("axios")
  const web3Lib = require("../lib/lib.web3.js");

  fastify.register(require('@fastify/redis'), {
    host: '127.0.0.1',
    port: 6379,
    password: "",
    family: 4
  })

  fastify.register(require('@fastify/cors'), {
    origin: '*',
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });

  fastify.addHook('onResponse', (request, reply, done) => {
    const now = new Date();
    const isoString = now.toISOString();
    console.log(
      `${chalk.gray("[")}${isoString} ${chalk.green("INFO")}${chalk.gray("]")} ${request.ip} ${request.method} ${request.url} HTTP/${request.raw.httpVersion} ${reply.getHeader('content-length') || 0} - ${reply.statusCode == 200 ? chalk.green(reply.statusCode) : chalk.red(reply.statusCode)} ${request.headers['user-agent']} ${chalk.cyan(reply.elapsedTime.toFixed(2))} ${chalk.green("ms")}`
    );
    done();
  })

  fastify.post("/health", async (request, reply) => {

    try {
      console.log("======================================================================")
      console.log(request.body[0].type)
      const data = request.body[0].tokenTransfers

      console.log(data)

      const mintAddress = data[1].mint
      const pairAddress = data[1].toUserAccount

      console.log("Mint Address => ", mintAddress)
      console.log("Pair Address => ", pairAddress)

      const token_social = await axios.get(`https://datapi.jup.ag/v1/assets/search?query=${mintAddress}`,
        {
          headers: {
            "User-Agent": "Thunder Client (https://www.thunderclient.com)"
          }
        }
      )

      // console.log("Token Social => ", token_social.data)
      console.log("Token Name => ", token_social.data[0].name)
      console.log("Token Symbol => ", token_social.data[0].symbol)
      console.log("Token Liquidity => ", token_social.data[0].liquidity)

      const token_security = await axios.get(`https://ultra-api.jup.ag/shield?mints=${mintAddress}&isJupiter=true`,
        {
          headers: {
            "User-Agent": "Thunder Client (https://www.thunderclient.com)"
          }
        })
      const warningsData = token_security.data.warnings
      const address = Object.keys(warningsData)[0];
      console.log(token_security.data.warnings[address]);

      return { status: "ok", message: "Bot backend is running" };
    } catch (error) {
      console.error('>> ERROR: /health >>');
    }
  });


  try {
    await redis.set("isPurchased", "false")

    await pumpPortal()
    console.log("Back-Testing => ", backTest)

    const walletAddress = await web3Lib.loadwallet(PRIVATEKEY)
    const privatKey = await web3Lib.loadPrivateKey(PRIVATEKEY)
    const thisConnection = await connection()
    // Create tip transaction
    const tipTx = await createJitoTipTransaction(
      thisConnection,
      privatKey,
      0.00001,  // fee in SOL (optional)
      ""        // phrase (optional)
    );
    console.log(chalk.green('💳') + " Wallet Address => \n", walletAddress.publicKey.toString())

    console.log(chalk.green('✔') + " Bot Backend is Running")
  } catch (error) {
    console.error('>> ERROR: Bot Backend error >> ', error);
  }
  return fastify
}


