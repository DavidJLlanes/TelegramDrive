'use strict';
// Ver package.json: si algún día se usa parseMode 'html', hay que quitar este sustituto de «overrides» en el package.json raíz.
exports.Parser = class Parser {
  constructor() { throw new Error('htmlparser2 no está instalado: esta aplicación no usa el formato HTML de Telegram'); }
};
