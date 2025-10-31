const botController = require("../controller/bot.controller")
const mongooseController = require("../controller/mongoose.controller")
const botMessageController = require("../component/bot.message.controller")
const TGBot = require("node-telegram-bot-api");
const config = require("../config/index");
const redis = require("./redis");
const token = config.TOKEN;
const bot = new TGBot(token, {
  polling: true,
  request: {
    agentOptions: {
      keepAlive: true,
      family: 4,
    },
  },
});

const botUserModel = require("../models/botusers.model");

const BotMenu = [
  { command: "start", description: "Welcome" },
  // { command: "help", description: " Help" },
  { command: "funds_management", description: "Funds_management" },
  { command: "order", description: "Order" },
  { command: "position", description: "Position" },
  { command: "stop_trade", description: "Stop Trade" },
  { command: "resume_trade", description: "Resume Trade" },
  { command: "subscription", description: "subscription" },
];

bot.setMyCommands(BotMenu);
bot.onText(/\/start/, (msg) => {
  console.log("msg => ", msg)
  botController.command_start(bot, msg);
});


bot.on("callback_query", async (callbackQuery) => {
  botController.callback_query(bot, callbackQuery);
  await redis.set("context", callbackQuery.data);
  bot.answerCallbackQuery(callbackQuery.id);
});

bot.on("message", async (msg) => {
  const userId = String(msg.from.id);
  const userName = msg.chat.first_name;

  const isUserExist = await botUserModel.findOne({ userId: userId })
  if (!isUserExist) {
    const newUser = new botUserModel({
      userId: userId,
      userName: userName,
    })
    await newUser.save();
  }
});


module.exports = bot