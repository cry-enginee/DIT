import dns from "../dns.js";
export const lookup = dns.promises.lookup;
export const resolve = dns.promises.resolve;
export const resolve4 = dns.promises.resolve4;
export const resolve6 = dns.promises.resolve6;
export default dns.promises;
