// Judul lowongan dan nama perusahaan ikut tampil di email dan kartu lowongan, jadi
// tidak boleh dipakai untuk menyelipkan tautan atau nomor kontak di luar OpenJob.
// Lebih longgar dari pemeriksaan pesan undangan: nama seperti "Kompas.com" tetap boleh.
const Joi = require("joi");
const LINK =
  /(https?:\/\/|www\.|\b(wa\.me|t\.me|bit\.ly|s\.id|linktr\.ee)\b|(\+62|\b0)8\d{2}[\s.-]?\d{3,4}[\s.-]?\d{3,5})/i;
const noLinks = (label) =>
  Joi.string()
    .trim()
    .max(255)
    .custom((v, h) =>
      LINK.test(v)
        ? h.message(label + " tidak boleh berisi tautan atau nomor kontak")
        : v,
    );
module.exports = { LINK, noLinks };
