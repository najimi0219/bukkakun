// Serve the same-version PDF.js worker and Japanese CMaps locally.
const fs = require("node:fs");
const path = require("node:path");
const pdfRoot = path.dirname(require.resolve("pdfjs-dist/package.json"));
const assets = path.join(__dirname,"public","brokerage-pdf");
fs.mkdirSync(assets,{recursive:true});
for (const folder of ["cmaps","standard_fonts","wasm"]) {
  fs.cpSync(path.join(pdfRoot,folder),path.join(assets,folder),{recursive:true,force:false});
}
fs.copyFileSync(path.join(pdfRoot,"build/pdf.min.mjs"),path.join(assets,"pdf.mjs"));
fs.copyFileSync(path.join(pdfRoot,"build/pdf.worker.min.mjs"),path.join(assets,"worker.mjs"));

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
};

module.exports = nextConfig;
