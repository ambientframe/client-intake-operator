import { ensurePdfs } from "../lib/pdf";

async function main() {
  const written = await ensurePdfs();
  console.log(`wrote ${written.length} fixture PDFs: ${written.join(", ")}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
