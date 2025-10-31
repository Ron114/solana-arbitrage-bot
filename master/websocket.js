const WebSocket = require('ws');

const stream = require("../component/stream.js")


module.exports = () => {

    const WS_URL = "wss://pumpportal.fun/api/data";
    let ws;
    let reconnectDelay = 3000; // 3s before reconnect

    function connect() {
        ws = new WebSocket(WS_URL);

        ws.on("open", () => {
            console.log("✅ Connected to Pump.fun WebSocket");

            // Subscribing to token creation events
            ws.send(JSON.stringify({ method: "subscribeNewToken" }));

            // // Subscribing to migration events
            // ws.send(JSON.stringify({ method: "subscribeMigration" }));

        });

        ws.on("message", (data) => {
            try {
                const tokenData = JSON.parse(data);
                // process your data
                stream.tokenVerify(tokenData, ws);
            } catch (error) {
                console.error(">> ERROR: websocket message >> ", error);
            }
        });

        ws.on("close", () => {
            console.log("❌ WebSocket closed. Reconnecting...");
            setTimeout(connect, reconnectDelay);
        });

        ws.on("error", (err) => {
            console.error("⚠️ WebSocket error:", err.message);
            ws.close(); // trigger reconnect
        });
    }

    connect();

}