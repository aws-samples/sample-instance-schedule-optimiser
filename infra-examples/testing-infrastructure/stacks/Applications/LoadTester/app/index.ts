import puppeteer from "puppeteer";

const sleep = (ms: number) =>
  new Promise(function timeout(r) {
    return setTimeout(r, ms);
  });

(async function main() {
  const uri = process.env["uri"];
  if (!uri) {
    throw new Error("no uri set in the env");
  } else {
    const browser = await puppeteer.launch({
      headless: true,
      slowMo: 200,
      args: ["--no-sandbox"],
    });
    const page = await browser.newPage();
    await page.goto(`http://${uri}`, {
      waitUntil: "networkidle2",
    });
    await sleep(1000);
    const div = await page.$("#apiResponse");
    const content = await div?.evaluate((e) => e.innerHTML);
    console.log(content);
    await browser.close();
  }
})();
