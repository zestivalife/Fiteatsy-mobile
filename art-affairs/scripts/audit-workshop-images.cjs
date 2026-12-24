const { createHash } = require("node:crypto");
const { mkdir, readFile, writeFile } = require("node:fs/promises");
const path = require("node:path");
(async () => {
  const root = process.cwd();
  const data = JSON.parse(await readFile(path.join(root, "data/workshops.runtime.json"), "utf8"));
  const hashes = new Map();
  async function hash(url) { if (!url) return null; if (hashes.has(url)) return hashes.get(url); try { const h = createHash("sha256").update(await readFile(path.join(root, "public", url.replace(/^\//, "")))).digest("hex"); hashes.set(url, h); return h; } catch { return null; } }
  const rows = [];
  for (const w of data) rows.push({ workshopId:w.id, title:w.title, fullDescription:w.description, category:w.category, existingImage:w.imageUrl||null, imageHash:await hash(w.imageUrl), duplicateWorkshopIds:[], imageSource:w.imageUrl?.includes("/pexels/")?"local Pexels asset":w.imageUrl?.includes("/generated/")?"generated/local asset":w.imageUrl?.includes("/original-outputs/")?"supplied output":"unknown", imageRelevance:"REQUIRES_INDIVIDUAL_REVIEW", replacementRequired:true, replacementImage:null, verificationStatus:"AUDIT_CREATED_NOT_VISUALLY_VERIFIED" });
  for (const row of rows) row.duplicateWorkshopIds = rows.filter(x=>x.imageHash && x.imageHash===row.imageHash && x.workshopId!==row.workshopId).map(x=>x.workshopId);
  const groups = [...new Set(rows.map(x=>x.imageHash).filter(Boolean))].map(h=>rows.filter(x=>x.imageHash===h)).filter(g=>g.length>1);
  const report={generatedAt:new Date().toISOString(),totalWorkshops:rows.length,publishedWorkshops:data.filter(w=>w.published).length,exactDuplicateGroups:groups.map(g=>({imageHash:g[0].imageHash,workshops:g.map(x=>x.workshopId),titles:g.map(x=>x.title)})),rows};
  const dir=path.join(root,"reports"); await mkdir(dir,{recursive:true}); await writeFile(path.join(root,"data/workshop-image-audit.json"),JSON.stringify(report,null,2)+"\n");
  const q=v=>`"${String(v??"").replaceAll('"','""')}"`;
  await writeFile(path.join(dir,"workshop-image-audit.csv"),["workshopId,title,description,existingImage,imageHash,duplicateWorkshopIds,imageSource,imageRelevance,replacementRequired,replacementImage,verificationStatus",...rows.map(x=>[x.workshopId,x.title,x.fullDescription,x.existingImage,x.imageHash,x.duplicateWorkshopIds.join("|"),x.imageSource,x.imageRelevance,x.replacementRequired,x.replacementImage,x.verificationStatus].map(q).join(","))].join("\n")+"\n");
  await writeFile(path.join(dir,"image-duplicates.csv"),["imageHash,workshopIds,titles",...report.exactDuplicateGroups.map(x=>[x.imageHash,x.workshops.join("|"),x.titles.join("|")].map(q).join(","))].join("\n")+"\n");
  await writeFile(path.join(dir,"image-validation-summary.md"),`# Workshop image validation\n\n- Total records audited: ${report.totalWorkshops}\n- Published records: ${report.publishedWorkshops}\n- Exact duplicate groups: ${report.exactDuplicateGroups.length}\n- Missing primary image URLs: ${rows.filter(x=>!x.existingImage).length}\n- Browser validation: BLOCKED — browser runtime module unavailable.\n- PostgreSQL validation: BLOCKED — configured Neon database unreachable.\n- Visual relevance: UNRESOLVED until rendered detail pages are inspected.\n- Overall status: FAIL / INCOMPLETE\n`);
  console.log(JSON.stringify({total:report.totalWorkshops,published:report.publishedWorkshops,duplicateGroups:groups.length}));
})();
