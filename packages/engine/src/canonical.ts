/**
 * Map HL description text to a stable instrument key.
 */
export function canonicalStock(desc: string): string {
  let d = desc.trim();
  const m = d.match(/^(.*?)\s+\d+(?:\.\d+)?\s+@\s+/);
  if (m) d = m[1].trim();

  const low = d.toLowerCase();

  if (low.includes("easyjet")) return "easyJet plc";
  if (low.includes("activision")) return "Activision Blizzard Inc";
  if (
    low.includes("chrome holding") ||
    low.includes("vg acquisition") ||
    low.includes("23andme")
  ) {
    return "VG Acquisition Corp";
  }
  if (low.includes("unilever")) return "Unilever plc";
  if (low.includes("magnum")) return "The Magnum Ice Cream Company";
  if (low.includes("spacex") || low.includes("space x")) return "SpaceX";
  if (low.includes("tkms")) return "TKMS GmbH";
  if (low.includes("thyssenkrupp")) return "Thyssenkrupp AG";
  if (low.includes("tesla")) return "Tesla Inc";
  if (low.includes("palantir")) return "Palantir Technologies Inc";
  if (low.includes("nvidia")) return "NVIDIA Corp";
  if (low.includes("super micro")) return "Super Micro Computer Inc";
  if (low.includes("sirius")) return "Sirius XM Holdings Inc";
  if (low.includes("advanced micro") || d.startsWith("AMD")) {
    return "Advanced Micro Devices Inc";
  }
  if (low.includes("asml")) return "ASML Holding NV";
  if (low.includes("intel")) return "Intel Corporation";
  if (low.includes("cisco")) return "Cisco Systems Inc";
  if (low.includes("adobe")) return "Adobe Inc";
  if (low.includes("apple")) return "Apple Inc";
  if (low.includes("baidu")) return "Baidu Inc";
  if (low.includes("airbnb")) return "Airbnb Inc";
  if (low.includes("bumble")) return "Bumble Inc";
  if (low.includes("coinbase")) return "Coinbase Global Inc";
  if (low.includes("logitech")) return "Logitech International SA";
  if (low.includes("mercadolibre") || low.includes("mercado libre")) {
    return "Mercadolibre Inc";
  }
  if (low.includes("nike")) return "Nike Inc";
  if (low.includes("opera")) return "Opera Ltd";
  if (low.includes("quantum computing")) return "Quantum Computing Inc";
  if (low.includes("salesforce")) return "Salesforce.com Inc";
  if (low.includes("scottish mortgage")) {
    return "Scottish Mortgage Investment Trust";
  }
  if (low.includes("edinburgh worldwide")) {
    return "Edinburgh Worldwide Investment Trust";
  }
  if (low.includes("strategy inc") || low.includes("microstrategy")) {
    return "Strategy Inc (MicroStrategy)";
  }
  if (low.includes("take two") || low.includes("take-two")) {
    return "Take-Two Interactive";
  }
  if (low.includes("texas instruments")) return "Texas Instruments";
  if (low.includes("ubiquiti")) return "Ubiquiti Inc";
  if (low.includes("harbour energy")) return "Harbour Energy plc";
  if (low.includes("natwest")) return "NatWest Group plc";
  if (low.includes("hl multi-index")) {
    return "HL Multi-Index Moderately Adventurous";
  }

  return d;
}

export function isTradeRef(ref: string): boolean {
  return ref.length > 1 && (ref[0] === "B" || ref[0] === "S") && /\d/.test(ref[1]);
}
