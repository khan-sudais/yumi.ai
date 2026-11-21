// Loaded as the very first import of the CLI entry so the YUMI AI terminal branding is active
// before any other module keeps a reference to process.stdout.write.
import { installYumiTerminalBrand } from "./brand-text.js";

if (process.env.YUMI_CLI === "1") {
  installYumiTerminalBrand();
}
