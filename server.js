import express from "express";
import twilio from "twilio";
import dotenv from "dotenv";
import session from "express-session";
import multer from "multer";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import crypto from "node:crypto";

dotenv.config();
const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const imageDir = path.join(__dirname, "imagenes");
const galleryFile = path.join(__dirname, "gallery-config.json");
const contentFile = path.join(__dirname, "site-content.json");
const seasonalFile = path.join(__dirname, "seasonal-config.json");
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: false }));
app.use(session({
  name: "ph_editor_session",
  secret: process.env.SESSION_SECRET || "CHANGE-THIS-SESSION-SECRET-BEFORE-PRODUCTION",
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", maxAge: 8 * 60 * 60 * 1000 }
}));

const required = ["TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_PHONE_NUMBER"];
const smsReady = required.every((key) => process.env[key]);
const client = smsReady ? twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN) : null;
const defaultReply = process.env.SMS_AUTO_REPLY || "Gracias por alojarte en nuestro hotel. ¡Que tengas una excelente estadía!";
const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, imageDir),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      cb(null, `galeria-${Date.now()}-${crypto.randomBytes(4).toString("hex")}${ext}`);
    }
  }),
  limits: { fileSize: 8 * 1024 * 1024, files: 12 },
  fileFilter: (_req, file, cb) => cb(null, ["image/jpeg","image/png","image/webp"].includes(file.mimetype))
});
const requireEditor = (req, res, next) => req.session?.isEditor ? next() : res.status(401).json({ ok:false, message:"Acceso no autorizado." });

app.get("/editor.html", (_req, res) => res.sendFile(path.join(__dirname, "editor.html")));
app.post("/api/editor/login", (req, res) => {
  const supplied = String(req.body?.password || "");
  const expected = String(process.env.EDITOR_PASSWORD || "");
  if (!expected || supplied.length !== expected.length ||
      !crypto.timingSafeEqual(Buffer.from(supplied), Buffer.from(expected))) {
    return res.status(401).json({ ok:false, message:"Clave incorrecta o EDITOR_PASSWORD no configurada en el servidor." });
  }
  req.session.isEditor = true;
  res.json({ ok:true });
});
app.post("/api/editor/logout", requireEditor, (req,res) => req.session.destroy(() => res.json({ok:true})));
app.get("/api/editor/session", (req,res) => res.json({authenticated:!!req.session?.isEditor}));
app.get("/api/editor/content", requireEditor, async (_req,res) => {
  try { res.json(JSON.parse(await fs.readFile(contentFile,"utf8"))); }
  catch { res.json({title:"Tu lugar de descanso en General Acha",subtitle:"General Acha · La Pampa",description:"Disfrutá una estadía cómoda y una atención cercana en General Acha."}); }
});
app.put("/api/editor/content", requireEditor, async (req,res) => {
  const allowed = ["title","subtitle","description"];
  const clean = {};
  for (const key of allowed) clean[key] = String(req.body?.[key] || "").slice(0, key==="description"?500:160);
  await fs.writeFile(contentFile, JSON.stringify(clean,null,2));
  res.json({ok:true});
});

app.get("/api/editor/seasonal", requireEditor, async (_req,res) => {
  try { res.json(JSON.parse(await fs.readFile(seasonalFile,"utf8"))); }
  catch { res.json({enabled:false,theme:"navidad",message:"Felices fiestas. Gracias por elegir PATAGONIA HOTEL.",startDate:"",endDate:""}); }
});
app.put("/api/editor/seasonal", requireEditor, async (req,res) => {
  const body=req.body||{};
  const startDate=String(body.startDate||""); const endDate=String(body.endDate||"");
  const validDate=v=>!v||/^\d{4}-\d{2}-\d{2}$/.test(v);
  if(!validDate(startDate)||!validDate(endDate)||(startDate&&endDate&&startDate>endDate)) return res.status(400).json({ok:false,message:"Revisá las fechas: el inicio debe ser anterior o igual al final."});
  const themes=["elegante","navidad","ano-nuevo","pascuas","patria"];
  const config={enabled:body.enabled===true||body.enabled==="true",theme:themes.includes(body.theme)?body.theme:"elegante",message:String(body.message||"").slice(0,180),startDate,endDate};
  await fs.writeFile(seasonalFile,JSON.stringify(config,null,2)); res.json({ok:true,config});
});
app.get("/api/public/seasonal", async (_req,res) => {
  try { res.set("Cache-Control","no-store"); res.json(JSON.parse(await fs.readFile(seasonalFile,"utf8"))); }
  catch { res.json({enabled:false}); }
});

app.get("/api/editor/public-content", async (_req,res) => {
  try { res.json(JSON.parse(await fs.readFile(contentFile,"utf8"))); }
  catch { res.json({}); }
});
app.get("/api/public/gallery", async (_req,res) => {
  try { res.json(JSON.parse(await fs.readFile(galleryFile,"utf8"))); }
  catch { res.json({images:[]}); }
});
app.post("/api/editor/gallery", requireEditor, upload.array("photos",12), async (req,res) => {
  const current = await fs.readFile(galleryFile,"utf8").then(JSON.parse).catch(()=>({images:[]}));
  const images = [...(current.images||[]), ...(req.files||[]).map(f=>({url:`/imagenes/${f.filename}`,alt:path.parse(f.originalname).name.replace(/[-_]/g," ")}))];
  const updated = { ...current, images };
  await fs.writeFile(galleryFile,JSON.stringify(updated,null,2));
  res.json({ok:true,images});
});
app.post("/api/editor/cover", requireEditor, upload.single("cover"), async (req,res) => {
  if (!req.file) return res.status(400).json({ok:false,message:"Seleccioná una imagen JPG, PNG o WEBP."});
  const current = await fs.readFile(galleryFile,"utf8").then(JSON.parse).catch(()=>({images:[]}));
  current.cover = `/imagenes/${req.file.filename}`;
  await fs.writeFile(galleryFile,JSON.stringify(current,null,2));
  res.json({ok:true,cover:current.cover});
});
app.delete("/api/editor/gallery/:index", requireEditor, async (req,res) => {
  const current = await fs.readFile(galleryFile,"utf8").then(JSON.parse).catch(()=>({images:[]}));
  const index = Number(req.params.index);
  if (!Number.isInteger(index) || index<0 || index>=current.images.length) return res.status(404).json({ok:false});
  current.images.splice(index,1);
  await fs.writeFile(galleryFile,JSON.stringify(current,null,2));
  res.json({ok:true,images:current.images});
});

app.post("/api/booking-confirmation", async (req,res) => {
  const { name, phone, reference, checkin, checkout, consent } = req.body || {};
  if (!consent) return res.status(400).json({ok:false,message:"Falta consentimiento SMS."});
  if (!phone) return res.status(400).json({ok:false,message:"Falta teléfono."});
  if (!smsReady) return res.status(503).json({ok:false,message:"SMS todavía no configurado."});
  try {
    const message = await client.messages.create({body:`Hola ${name||""}. Recibimos tu solicitud ${reference||""} para ${checkin||""} al ${checkout||""}. Patagonia Hotel se comunicará para confirmar disponibilidad.`,from:process.env.TWILIO_PHONE_NUMBER,to:phone});
    res.json({ok:true,sid:message.sid});
  } catch(error) { console.error("SMS:",error.message); res.status(502).json({ok:false,message:"No se pudo enviar el SMS."}); }
});
app.post("/webhooks/twilio/incoming", twilio.webhook({validate:process.env.NODE_ENV==="production"}), async(req,res)=>{
  const from=req.body.From;
  if(from && smsReady) try { await client.messages.create({body:defaultReply,from:process.env.TWILIO_PHONE_NUMBER,to:from}); } catch(error) { console.error("SMS entrante:",error.message); }
  res.type("text/xml").send("<Response></Response>");
});

// Static content after the protected editor API routes.
app.use(express.static(__dirname));
const port=Number(process.env.PORT||3000);
app.listen(port,()=>console.log(`Patagonia Hotel en http://localhost:${port}`));
