'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const sharp = require('sharp');

const MAX_FOTOS = 15;
const MAX_MB = 15;

// Recibe las fotos en memoria; luego se comprimen y se guardan como JPG.
const recibirFotos = (campo, max = MAX_FOTOS) => multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_MB * 1024 * 1024, files: max },
  fileFilter: (req, file, cb) => cb(null, /^image\//.test(file.mimetype)),
}).array(campo, max);

// Guarda una foto en dos tamaños: grande (1600px) y miniatura (600px).
async function guardarFoto(buffer, carpeta) {
  fs.mkdirSync(carpeta, { recursive: true });
  const nombre = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}.jpg`;
  const base = sharp(buffer, { failOn: 'none' }).rotate();
  await base.clone().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 80, mozjpeg: true }).toFile(path.join(carpeta, nombre));
  await base.clone().resize({ width: 600, height: 600, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 75, mozjpeg: true }).toFile(path.join(carpeta, 'mini-' + nombre));
  return nombre;
}

async function guardarFotos(files, carpeta) {
  const nombres = [];
  for (const f of files || []) {
    try {
      nombres.push(await guardarFoto(f.buffer, carpeta));
    } catch (e) {
      // Archivo dañado o no es imagen: se ignora.
    }
  }
  return nombres;
}

function borrarFoto(carpeta, nombre) {
  for (const n of [nombre, 'mini-' + nombre]) {
    const p = path.join(carpeta, path.basename(n));
    fs.rm(p, { force: true }, () => {});
  }
}

module.exports = { recibirFotos, guardarFotos, borrarFoto, MAX_FOTOS };
