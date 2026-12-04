const fs = require("node:fs");
const path = require("node:path");

const webDir = path.resolve(__dirname);
const rootDir = path.resolve(webDir, "..");
const htmlPath = path.join(webDir, "index.html");
const cssPath = path.join(webDir, "styles.css");
const feedPath = path.join(webDir, "lbank-feed.js");
const configPath = path.join(webDir, "lbank-config.js");
const bundlePath = path.join(webDir, ".standalone-app.js");
const outputDir = path.join(rootDir, "dist");
const outputPath = path.join(outputDir, "Journal-Trade-Standalone.html");

function read(file) {
  if (!fs.existsSync(file)) throw new Error("Required build input is missing: " + file);
  return fs.readFileSync(file, "utf8");
}
function inlineSafe(source, label) {
  if (/<\/script/i.test(source)) {
    throw new Error(label + " contains a closing script tag and cannot be safely inlined.");
  }
  return source;
}

let html = read(htmlPath);
const css = read(cssPath);
const feed = inlineSafe(read(feedPath), "lbank-feed.js");
const config = inlineSafe(read(configPath), "lbank-config.js");
const app = inlineSafe(read(bundlePath), "bundled app.js");

if (!html.includes('<link rel="stylesheet" href="./styles.css">')) {
  throw new Error("Could not locate the expected stylesheet link in web/index.html.");
}
if (!html.includes('<script src="./lbank-config.js"></script>')) {
  throw new Error("Could not locate the expected LBank proxy configuration script in web/index.html.");
}
if (!html.includes('<script src="./lbank-feed.js"></script>')) {
  throw new Error("Could not locate the expected LBank feed script in web/index.html.");
}
if (!html.includes('<script type="module" src="./app.js"></script>')) {
  throw new Error("Could not locate the expected ES module entry point in web/index.html.");
}

html = html.replace('<link rel="stylesheet" href="./styles.css">', "<style>\n" + css + "\n</style>");
html = html.replace('<script src="./lbank-config.js"></script>', "<script>\n" + config + "\n</script>");
html = html.replace('<script src="./lbank-feed.js"></script>', "<script>\n" + feed + "\n</script>");
html = html.replace('<script type="module" src="./app.js"></script>', "<script>\n" + app + "\n</script>");

if (/type="module"|src="\\.\\/app\\.js"|src="\\.\\/lbank-feed\\.js"|src="\\.\\/lbank-config\\.js"|href="\\.\\/styles\\.css"/i.test(html)) {
  throw new Error("Standalone output still contains a local module or asset reference.");
}

fs.mkdirSync(outputDir, { recursive: true });
fs.writeFileSync(outputPath, html, "utf8");
fs.rmSync(bundlePath, { force: true });
console.log("Created " + path.relative(rootDir, outputPath));
