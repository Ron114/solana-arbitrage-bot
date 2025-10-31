const fs = require('fs');
const path = require("path");
const filePath = 'database/mockup.json';

exports.transactionHistory = async ({ action, pubKey, mint, solAmount, tokenAmount, pool }) => {

  // New data to add
  const newData = {
    action: action,
    pubKey: pubKey,
    mint: mint,
    solAmount: solAmount,
    tokenAmount: tokenAmount,
    pool: pool
  };

  // Read the existing file
  fs.readFile(filePath, 'utf8', (err, data) => {
    let jsonArray = [];

    if (!err && data) {
      try {
        const parsed = JSON.parse(data);

        // If the file contains an array, use it
        if (Array.isArray(parsed)) {
          jsonArray = parsed;
        }
        // If the file contains an object, convert to array
        else if (typeof parsed === 'object') {
          jsonArray = [parsed];
        }
        // Otherwise, leave empty array
      } catch (parseErr) {
        console.error("Error parsing JSON. Starting with empty array.");
      }
    }

    // Add the new data
    jsonArray.push(newData);

    // Write back to file
    fs.writeFile(filePath, JSON.stringify(jsonArray, null, 2), (err) => {
      if (err) console.error("Error writing file:", err);
      else console.log("New data added successfully!");
    });
  });
}


exports.updateHistory = async ({ pubKey, mint, liquidity, solAmount, pool, sellPrice, buyPrice, holders, init_sol }) => {
  try {
    const filePath = path.join(__dirname, "../database/mockup.json");
    const baseFileName = path.join(__dirname, "../database/mockup");
    const maxLines = 15000; // or maxSize if you prefer

    let jsonArray = [];

    // Check if file exists and rename if too many lines
    if (fs.existsSync(filePath)) {
      const data = fs.readFileSync(filePath, "utf8");
      const lineCount = data.split(/\r\n|\r|\n/).length;

      if (lineCount > maxLines) {
        const newName = `${baseFileName}_${Date.now()}.json`;
        fs.renameSync(filePath, newName);
        console.log(`File renamed to ${newName} because it exceeded ${maxLines} lines`);
      } else if (data) {
        try {
          jsonArray = JSON.parse(data);
          if (!Array.isArray(jsonArray)) jsonArray = [];
        } catch {
          jsonArray = [];
        }
      }
    }

    // Update or add record
    const recordIndex = jsonArray.findIndex(
      (item) => item.pubKey === pubKey && item.mint === mint && item.pool === pool
    );

    const time = new Intl.DateTimeFormat("ja-JP", {
      timeZone: "Asia/Tokyo",
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit"
    }).format(new Date());

    if (recordIndex === -1) {
      jsonArray.push({
        pubKey, mint, liquidity, holders, solAmount, pool, init_sol,
        buyPrice, sellPrice,
        rate: (sellPrice - buyPrice) * 100 / buyPrice,
        profit: (sellPrice - buyPrice) * solAmount / buyPrice,
        date: time
      });
      console.log("Added new record!");
    } else {
      if (liquidity !== undefined) jsonArray[recordIndex].liquidity = liquidity;
      if (solAmount !== undefined) jsonArray[recordIndex].solAmount = solAmount;
      if (sellPrice !== undefined) jsonArray[recordIndex].sellPrice = sellPrice;
      if (buyPrice !== undefined) jsonArray[recordIndex].buyPrice = buyPrice;
      jsonArray[recordIndex].rate = (sellPrice - buyPrice) / buyPrice * 100;
      jsonArray[recordIndex].profit = jsonArray[recordIndex].rate * solAmount / 100;
      console.log("Updated existing record!");
    }

    // Write updated array to file
    fs.writeFileSync(filePath, JSON.stringify(jsonArray, null, 2));

  } catch (err) {
    console.error("❌ Error updating history:", err);
  }
};


exports.saveLog = async (tokenData, mintAddress, poolInfo) => {
  const baseFileName = "../database/token_list";
  const dir = __dirname;
  const logPath = path.join(dir, `${baseFileName}.txt`);
  const japanTime = new Date().toLocaleString("en-US", {
    timeZone: "Asia/Tokyo",
  });


  const logMessage = `
=============================
📌 Transaction Log
-----------------------------
Transaction: ${JSON.stringify(tokenData, null, 2)}
Mint Address: ${mintAddress}
Pool Info: ${JSON.stringify(poolInfo, null, 2)}
Timestamp: ${japanTime}
`;

  try {
    // Check if file exists and size
    if (fs.existsSync(logPath)) {
      const stats = fs.statSync(logPath);
      const maxSize = 1_000_000; // 1MB

      if (stats.size > maxSize) {
        // Rename old file with timestamp
        const newName = path.join(
          dir,
          `${baseFileName}_${Date.now()}.txt`
        );
        fs.renameSync(logPath, newName);
      }
    }

    // Append log
    fs.appendFileSync(logPath, logMessage);
  } catch (err) {
    console.error("❌ Error writing log:", err);
  }
};

exports.saveTokenHolderPercentage = async (mintAddress, maxHolderTokenPercentage) => {
  const baseFileName = "../database/token_holder";
  const dir = __dirname;
  const logPath = path.join(dir, `${baseFileName}.txt`);

  const logMessage = `
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
Token Holder Percentage
mintAddress : ${mintAddress}
percentage  : ${maxHolderTokenPercentage}
Timestamp   : ${new Date().toISOString()}
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~\n`;

  try {
    // Check if file exists and size
    if (fs.existsSync(logPath)) {
      const stats = fs.statSync(logPath);
      const maxSize = 1_000_000; // 1MB

      if (stats.size > maxSize) {
        // Rename old file with timestamp
        const newName = path.join(
          dir,
          `${baseFileName}_${Date.now()}.txt`
        );
        fs.renameSync(logPath, newName);
      }
    }

    // Append log
    fs.appendFileSync(logPath, logMessage);
  } catch (err) {
    console.error("❌ Error writing log:", err);
  }
};