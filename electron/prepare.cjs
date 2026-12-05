"use strict";

const fs = require("node:fs");
const path = require("node:path");

const webDir = path.join(__dirname, "..", "web");
const sourcePath = path.join(webDir, "index.html");
const outputPath = path.join(webDir, "electron.html");
let html = fs.readFileSync(sourcePath, "utf8");

const moduleEntry = '<script type="module" src="./app.js"></script>';
if (!html.includes(moduleEntry)) {
  throw new Error("Could not find the web application module entry point.");
}
html = html.replace(moduleEntry, '<script src="./.electron-app.js"></script>');
fs.writeFileSync(outputPath, html, "utf8");
