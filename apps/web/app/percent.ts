/** What a person typed as a percentage: "8,5", "8.5" or "-10". Not a number → NaN. A number field drops the comma in some browsers, and 8,5 became 85. */
export const parsePercent=(text:string)=>{const t=text.trim().replace(',','.').replace('−','-');return /^-?\d{1,4}(\.\d{1,2})?$/.test(t)?Number(t):NaN};
