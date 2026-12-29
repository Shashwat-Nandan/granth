import { DOMParser } from 'linkedom';
import { unzipSync } from 'fflate';
export const dom = {
  unzipSync,
  parse: html => new DOMParser().parseFromString(/<html[\s>]/i.test(html) ? html : `<html><head></head><body>${html}</body></html>`, 'text/html'),
};
