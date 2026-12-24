const JavaScriptObfuscator = require("javascript-obfuscator");
const fs = require("fs");

const files = ["script.js", "auth.js"];

for (const f of files) {
  const code = fs.readFileSync(f, "utf8");
  const obf = JavaScriptObfuscator.obfuscate(code, {
    compact: true,
    controlFlowFlattening: true,
    controlFlowFlatteningThreshold: 0.75,
    deadCodeInjection: true,
    deadCodeInjectionThreshold: 0.4,
    stringArray: true,
    stringArrayThreshold: 0.75,
    stringArrayEncoding: ["base64"],
    identifierNamesGenerator: "hexadecimal"
  }).getObfuscatedCode();
  const out = f.replace(".js", ".obf.js");
  fs.writeFileSync(out, obf);
  console.log("Готово:", out);
}