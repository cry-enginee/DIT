// DIT Standard Library: url (WHATWG URL & URLSearchParams re-export)

const URLCtor = URL;
const USPCtor = URLSearchParams;

export { URLCtor as URL, USPCtor as URLSearchParams };

export function parse(input, base) {
    return new URLCtor(input, base);
}

export function format(u) {
    return u ? String(u) : "";
}

export default { URL: URLCtor, URLSearchParams: USPCtor, parse, format };
