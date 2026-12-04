'use strict';
// Independent direct arithmetic oracle for the pinned expression vocabulary.
// No AST imports, dynamic evaluation, or output of upstream declarations.
function expectedCreatureFeatureDelta(source,p){
 switch(source.replace(/\s+/g,'')){
  case '1':return 1;
  case '2':return 2;
  case '4':return 4;
  case 'trait':return p.trait;
  case 'hp':return p.hp;
  case 'hpActual*0.33':return 0.33*p.hpActual;
  case 'Math.floor((expectedCr<=10)?hp*0.25:0)':return p.expectedCr>10?0:Math.floor(p.hp/4);
  case '((expectedCr>=0&&expectedCr<=4)?10*trait:((expectedCr>=5&&expectedCr<=10)?20*trait:((expectedCr>=11)?30*trait:0)))':return p.trait*(p.expectedCr<5?10:p.expectedCr<11?20:30);
  case 'trait*3':return 3*p.trait;
  case '((expectedCr>=0&&expectedCr<=4)?7:((expectedCr>=5&&expectedCr<=10)?14:((expectedCr>=11&&expectedCr<=16)?21:((expectedCr>=17)?28:0))))':return 7*(p.expectedCr<5?1:p.expectedCr<11?2:p.expectedCr<17?3:4);
  default:return undefined;
 }
}
module.exports={expectedCreatureFeatureDelta};
