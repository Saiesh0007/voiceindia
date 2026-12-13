// Which language is this person speaking? Used once, on a phone where nobody picked a language:
// the first sentence that clearly sounds Hindi, Marathi or English sets the app's language
// (it can be changed in Settings any time). Words, not letters: Hindi and Marathi share
// Devanagari, and Chrome's Hindi recogniser often writes English words in Devanagari too.

const words = s => s.split(/\s+/).filter(Boolean);
const HI = new Set(words(`
  है हैं था थी थे किया किए किये दिया दिए दिये लिया लिए लिये का की के को ने में नहीं नही कितना कितनी कितने क्या और लिखो लिख लिखिए
  करो करिए कीजिए दिखाओ खोलो भेजो बताओ बताइए हुआ हुई हुए गया गई गए आया आए आई वाला वाली वाले चाहिए अभी कल हाँ हां कौन किसका किसको
  उनका उसका इसका मेरा मेरी हमारा कुछ सब सबका रहा रही रहे दो दें दीजिए लो लीजिए पर से तक भी बहुत
  hai hain tha thi kiya kiye diya diye liya liye ka ki ke ko ne mein nahi nahin kitna kitne kya aur likho karo dikhao kholo bhejo batao
  hua hui gaya gayi aaya chahiye abhi haan kaun kiska mera hamara kuch sab raha rahe dijiye lijiye bahut`));
const MR = new Set(words(`
  आहे आहेत होते होता होती झाले झाला झाली झाल्या केले केला केली केल्या दिले दिला दिली दिल्या घेतले घेतला घेतली पाहिजे किती नाही नको आणि
  मला मी तुम्ही आम्ही त्यांनी त्यांचे त्यांची यांचे यांची यांनी कोणाचे कोणी काय सांगा करा द्या घ्या पाठवा दाखवा उघडा लिहा ठेवा
  हिशोब पावती उरले उरला उरली एकूण सगळ्यांचे सगळे मध्ये च्या चा ची चे रुपयांचे रुपयांची रुपयांचा
  ahe ahet hote hota zhale jhale zala jhala kele kela dile dila ghetle pahije kiti nako ani mala tumhi amhi kay sanga kara dya ghya
  pathva dakhva ughda liha hishob pavti urle ekun madhe`));
const EN = new Set(words(`
  the is are was of and how much what who paid gave give has have his her for from with owes owe please show open rupees rupee
  took bought sold credit payment today total remind send my me can you it this that each per
  द इज़ इज ऑफ़ ऑफ एंड हाउ मच व्हाट हू पेड गेव गिव हैज़ हैज हिज़ फॉर फ्रॉम विद ओज़ रुपीज़ रुपीस टुक बॉट सोल्ड
  टुडे माय कैन यू इट दिस दैट ईच`));

// Hindi words that only look like a Marathi case ending
const HI_LA = new Set(words('वाला मसाला ताला पहला केला चाचा बेचा खाला')); 
const norm = w => w.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');

/**
 * @returns 'hi' | 'mr' | 'en' | null (not sure yet: too few telling words, or a tie)
 */
export function detectLang(text) {
  const toks = String(text || '').split(/\s+/).map(norm).filter(Boolean);
  if (!toks.length) return null;
  const score = { hi: 0, mr: 0, en: 0 };
  let latin = 0;
  for (const w of toks) {
    if (/^[a-z]+$/.test(w)) latin++;
    if (HI.has(w)) score.hi++;
    if (MR.has(w)) score.mr++;
    if (EN.has(w)) score.en++;
    // Marathi case endings on a name or a word: "सुनीताला", "रमेशचे", "दुकानाची"
    if (/\S{2,}(च्या|ांनी|ंनी|ाची|ाचे|ाचा|ीला|ेला|ाला)$/.test(w) && !HI.has(w) && !HI_LA.has(w)) score.mr += 0.5;
  }
  // a sentence typed or heard in Roman letters with no Hindi or Marathi words is English
  if (latin / toks.length > 0.6 && score.hi === 0 && score.mr === 0 && score.en > 0) return 'en';
  const ranked = Object.entries(score).sort((a, b) => b[1] - a[1]);
  const [best, second] = ranked;
  if (best[1] < 1 || best[1] - second[1] < 1) return null;
  return best[0];
}
