// Configuração pública do app Web do Firebase (não é segredo)
const firebaseConfig = {
  apiKey: 'AIzaSyADfBJFaEDmIpGMbsY4KeYeG11cdRu39_s',
  authDomain: 'myleadsmaps.firebaseapp.com',
  projectId: 'myleadsmaps',
  storageBucket: 'myleadsmaps.firebasestorage.app',
  messagingSenderId: '638351811419',
  appId: '1:638351811419:web:c935ca750e6794ef31f07e'
};

export default function handler(req, res) {
  res.status(200).json(firebaseConfig);
}
