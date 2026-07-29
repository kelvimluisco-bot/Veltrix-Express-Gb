// A Vercel invoca este módulo como uma função serverless por requisição.
// Exportar diretamente o app Express (que é apenas uma função (req,res)=>{})
// funciona nativamente com o runtime Node.js da Vercel.
module.exports = require('../app');
