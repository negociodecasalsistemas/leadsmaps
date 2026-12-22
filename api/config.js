// Configuração pública do app Web do Firebase (não é segredo)
export default function handler(req, res) {
  try { res.status(200).json(JSON.parse(process.env.FIREBASE_WEB_CONFIG)); }
  catch { res.status(500).json({ error: 'Falta a variável FIREBASE_WEB_CONFIG na Vercel.' }); }
}
