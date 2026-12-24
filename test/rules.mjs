import {train,topRules,FN} from '../js/rules.js'; train(); for(const r of topRules(60)) console.log(r.part,'|',r.when,'->',FN[r.fn][0],Math.round(r.p*100)+'%',r.seen);
