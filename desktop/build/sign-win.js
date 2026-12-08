// Windows code signing hook for electron-builder (win.signtoolOptions.sign).
// Signs with SSL.com eSigner cloud signing (no hardware token) when these environment variables are set
// by .github/workflows/desktop.yml from repository secrets:
//   ES_USERNAME, ES_PASSWORD, ES_TOTP_SECRET, ES_CREDENTIAL_ID (optional), CODESIGNTOOL_DIR
// Without them it does nothing, so unsigned builds keep working.
"use strict";

const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

exports.default = async function sign(configuration) {
  const file = configuration.path;
  const { ES_USERNAME, ES_PASSWORD, ES_TOTP_SECRET, ES_CREDENTIAL_ID, CODESIGNTOOL_DIR } = process.env;
  if (!ES_USERNAME || !ES_PASSWORD || !ES_TOTP_SECRET || !CODESIGNTOOL_DIR) {
    console.log(`  • not signing ${path.basename(file)} (no eSigner secrets)`);
    return;
  }
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "esign-"));
  const args = [
    "sign",
    `-username=${ES_USERNAME}`,
    `-password=${ES_PASSWORD}`,
    `-totp_secret=${ES_TOTP_SECRET}`,
    `-input_file_path=${file}`,
    `-output_dir_path=${outDir}`,
  ];
  if (ES_CREDENTIAL_ID) args.push(`-credential_id=${ES_CREDENTIAL_ID}`);
  const tool = path.join(CODESIGNTOOL_DIR, process.platform === "win32" ? "CodeSignTool.bat" : "CodeSignTool.sh");
  // Secrets go in argv because that is the only way CodeSignTool takes them; never echo the command.
  execFileSync(tool, args, { cwd: CODESIGNTOOL_DIR, stdio: ["ignore", "inherit", "inherit"], shell: process.platform === "win32" });
  const signed = path.join(outDir, path.basename(file));
  if (!fs.existsSync(signed)) throw new Error(`eSigner did not produce ${path.basename(file)}`);
  fs.copyFileSync(signed, file);
  fs.rmSync(outDir, { recursive: true, force: true });
  console.log(`  • signed ${path.basename(file)} with eSigner`);
};
