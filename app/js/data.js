// The item dictionary: built-in items, their names in Hindi, Marathi and English, and words that match them.
// Pure module: no DOM, so tests can import it. No demo data lives here.

// unit: what the price is for (kg, l, packet, piece). alt: other units and how
// many base units each one is ("1 litre of milk = 2 packets of 500 ml").
// Prices are starting points; the shopkeeper changes any of them
// by voice ("पारले जी का भाव 10 रुपये") and adds their own items the same way.
export const ITEMS = {
  atta:    { hi: 'आटा', mr: 'पीठ', en: 'flour', unit: 'kg', price: 45, words: ['atta', 'aata', 'aatta', 'आटा', 'peeth', 'पीठ', 'flour', 'gehun', 'गेहूँ'] },
  rice:    { hi: 'चावल', mr: 'तांदूळ', en: 'rice', unit: 'kg', price: 60, words: ['chawal', 'chaval', 'चावल', 'tandul', 'तांदूळ', 'तांदूळ', 'rice'] },
  dal:     { hi: 'दाल', mr: 'डाळ', en: 'dal', unit: 'kg', price: 150, words: ['dal', 'daal', 'दाल', 'डाळ', 'dhal', 'lentils'] },
  oil:     { hi: 'तेल', mr: 'तेल', en: 'oil', unit: 'l', price: 160, alt: { packet: 1, bottle: 1 }, words: ['tel', 'तेल', 'oil'] },
  sugar:   { hi: 'चीनी', mr: 'साखर', en: 'sugar', unit: 'kg', price: 46, words: ['cheeni', 'chini', 'चीनी', 'shakkar', 'शक्कर', 'sakhar', 'साखर', 'sugar'] },
  milk:    { hi: 'दूध', mr: 'दूध', en: 'milk', unit: 'packet', price: 34, alt: { l: 2, ml: 0.002 }, words: ['doodh', 'dudh', 'दूध', 'milk'] },
  tea:     { hi: 'चाय पत्ती', mr: 'चहा', en: 'tea', unit: 'packet', price: 130, alt: { g: 0.004 }, words: ['chai', 'chay', 'चाय', 'patti', 'पत्ती', 'chaha', 'चहा', 'tea'] },
  soap:    { hi: 'साबुन', mr: 'साबण', en: 'soap', unit: 'piece', price: 35, alt: { packet: 1 }, words: ['sabun', 'saabun', 'साबुन', 'saban', 'साबण', 'soap'] },
  salt:    { hi: 'नमक', mr: 'मीठ', en: 'salt', unit: 'packet', price: 28, alt: { kg: 1 }, words: ['namak', 'नमक', 'meeth', 'मीठ', 'salt'] },
  eggs:    { hi: 'अंडे', mr: 'अंडी', en: 'eggs', unit: 'piece', price: 7, alt: { dozen: 12 }, words: ['anda', 'ande', 'अंडा', 'अंडे', 'andi', 'अंडी', 'egg', 'eggs'] },
  bread:   { hi: 'ब्रेड', mr: 'ब्रेड', en: 'bread', unit: 'packet', price: 45, words: ['bread', 'ब्रेड', 'pav', 'पाव', 'double roti'] },
  parleg:  { hi: 'पारले-जी', mr: 'पारले-जी', en: 'Parle-G', unit: 'packet', price: 10,
    words: ['parle', 'parleg', 'parle g', 'parle ji', 'parle gee', 'पारले', 'पारले जी', 'पार्ले', 'पार्ले जी', 'पारलेजी', 'parle g biscuit', 'parle biscuit', 'पारले जी बिस्किट'] },
  biscuit: { hi: 'बिस्किट', mr: 'बिस्किट', en: 'biscuits', unit: 'packet', price: 10, words: ['biscuit', 'biskut', 'बिस्किट', 'बिस्कुट', 'biscuits'] },
  noodles: { hi: 'मैगी', mr: 'मॅगी', en: 'Maggi', unit: 'packet', price: 15, words: ['maggi', 'मैगी', 'मॅगी', 'noodles', 'नूडल्स', 'maggi noodles'] },
  chips:   { hi: 'चिप्स', mr: 'चिप्स', en: 'chips', unit: 'packet', price: 10, words: ['chips', 'चिप्स', 'kurkure', 'कुरकुरे', 'namkeen', 'नमकीन'] },
  ghee:    { hi: 'घी', mr: 'तूप', en: 'ghee', unit: 'l', price: 650, alt: { kg: 1 }, words: ['ghee', 'ghi', 'घी', 'toop', 'tup', 'तूप'] },
  spices:  { hi: 'मसाला', mr: 'मसाला', en: 'spices', unit: 'packet', price: 10, words: ['masala', 'मसाला', 'mirchi', 'मिर्च', 'haldi', 'हल्दी', 'spices'] },
  veg:     { hi: 'सब्ज़ी', mr: 'भाजी', en: 'vegetables', unit: 'kg', price: 40, words: ['sabzi', 'sabji', 'सब्ज़ी', 'सब्जी', 'bhaji', 'भाजी', 'vegetables', 'vegetable'] },
  potato:  { hi: 'आलू', mr: 'बटाटा', en: 'potatoes', unit: 'kg', price: 30, words: ['aloo', 'alu', 'आलू', 'batata', 'बटाटा', 'potato', 'potatoes'] },
  onion:   { hi: 'प्याज़', mr: 'कांदा', en: 'onions', unit: 'kg', price: 40, words: ['pyaaz', 'pyaj', 'pyaz', 'प्याज', 'प्याज़', 'kanda', 'कांदा', 'onion', 'onions'] },
  tomato:  { hi: 'टमाटर', mr: 'टोमॅटो', en: 'tomatoes', unit: 'kg', price: 40, words: ['tamatar', 'टमाटर', 'tomato', 'tomatoes', 'टोमॅटो'] },
  curd:    { hi: 'दही', mr: 'दही', en: 'curd', unit: 'packet', price: 35, words: ['dahi', 'दही', 'curd'] },
  paneer:  { hi: 'पनीर', mr: 'पनीर', en: 'paneer', unit: 'packet', price: 90, alt: { g: 0.005 }, words: ['paneer', 'पनीर'] },
  ration:  { hi: 'महीने का राशन', mr: 'महिन्याचे रेशन', en: 'monthly ration', unit: null, price: null, words: ['rashan', 'ration', 'राशन', 'रेशन', 'kirana'] }
};

