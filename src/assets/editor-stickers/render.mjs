import sharp from 'sharp';
import { mkdir, writeFile } from 'node:fs/promises';

// Original illustrations. Run from the repository root with node src/assets/editor-stickers/render.mjs.
const ink='#342234', white='#fffdf7', yellow='#ffc443', mint='#5ce9c0', rose='#ff4163', pink='#ff92ae', purple='#9473ff', blue='#49c9ff', orange='#ff8746';
const grad=id=>'url(#'+id+')';
const defs = [['sun','#fff268','#ffa41c'],['berry','#ff8080','#e91a55'],['water','#a9fbff','#289cee'],['paw','#fff7db','#ffbc75'],['lilac','#e9cfff','#9473ff']].map(([id,a,b])=>
  `<linearGradient id="${id}" x2="0.22" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`).join('');
const paint=(fill,s,w)=>` fill="${fill}" stroke="${s}" stroke-width="${w}"`;
const path=(d,f=ink,s='none',w=3)=>`<path d="${d}"${paint(f,s,w)}/>`;
const p=(d,f,w=3.3)=>path(d,f,ink,w);
const l=(d,s=ink,w=3.5)=>path(d,'none',s,w);
const c=(x,y,r,f=ink,ry=r,s='none',w=3)=>`<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${ry}"${paint(f,s,w)}/>`;
const g=(x,y,inside,k=1,angle=0)=>`<g transform="translate(${x} ${y}) rotate(${angle}) scale(${k})">${inside}</g>`;
const both=fn=>[-1,1].map(fn).join('');
const heart=(f=grad('berry'),w=2.7)=>p('M0 19C-6 14 -23 4 -20 -10C-18 -21 -5 -21 0 -12C5 -21 18 -21 20 -10C23 4 6 14 0 19Z',f,w)+l('M-14 -8Q-12 -14 -8 -12',white,2.5);
const sparkle=(x,y,k=1,f=yellow)=>g(x,y,p('M0 -12Q2 -2 10 0Q2 2 0 12Q-2 2 -10 0Q-2 -2 0 -12Z',f,2),k);
const star=p('M0 -14L4 -5L14 -4L7 3L9 13L0 8L-9 13L-7 3L-14 -4L-4 -5Z',yellow,2.5);
const drop=p('M0 -14C-28 15 26 15 0 -14Z',grad('water'),2)+c(-2,1,2,white);
const wide=c(0,0,10,white,12,ink,2.3)+c(1,1,6,ink,8)+c(3,-2,2.4,white);
const dot=c(0,0,4.7,ink,7)+c(-1,-3,1.3,white);
const closed=l('M-8 2Q0 -10 8 2',ink,4);
const wink=l('M7 -5L-6 0L7 4',ink,4);
const eye={dot,wide,closed,wink,heart:g(0,0,heart(),.7),star:g(0,0,star,.93),tired:l('M-8 -2Q0 5 8 -2'),
  dead:l('M-6 -6L6 6M-6 6L6 -6'),flat:l('M-8 0H8',ink,4),tiny:c(0,0,2.5),side:c(0,0,10,white,9,ink,2.6)+c(4,0,5.6),
  spiral:l('M-1 0C3 -6 9 4 0 7C-12 8 -10 -10 2 -9Q10 -8 10 0',ink,3),
  sad:l('M-9 0L6 -6')+c(0,4,4,ink,6),mad:l('M-9 -6L8 1')+c(0,4,4,ink,6)};
const grin=p('M-21 -6Q0 -2 21 -6Q17 16 0 16Q-17 16 -21 -6Z',ink)+path('M-12 9Q0 1 12 9Q0 18 -12 9',rose)+path('M-18 -4Q0 0 18 -4L15 1Q0 4 -15 1Z',white);
const mouth={grin,smile:l('M-13 -2Q0 12 13 -2'),flat:l('M-10 2H10'),sad:l('M-11 5Q0 -6 11 5'),open:c(0,2,7,ink,10),
  smug:l('M-12 3Q4 8 14 -5'),kiss:l('M-4 -7Q9 -5 0 0Q9 5 -4 7'),cat:l('M-12 0Q-8 9 0 0Q8 9 12 0'),
  tongue:p('M-12 0V6C-12 23 12 23 12 6V0Z',rose)+l('M-18 0H18M0 0V8'),
  teeth:p('M-13 -5H13Q22 1 13 8H-13Q-22 1 -13 -5Z',white)+l('M-16 1H16M-6 -4V7M5 -4V7',ink,1.8)};
const glasses=p('M-36 -6H-4Q-4 12 -18 12Q-30 12 -33 -2ZM4 -6H36L33 -2Q30 12 18 12Q4 12 4 -6Z',ink)+l('M-5 -3H5')+l('M-24 4L-18 -3M13 4L19 -3',white,2.6);
const cheeks=both(s=>c(s*27,9,7,'#ff8368',4.5));
const tears=both(s=>g(s*35,12,drop,1.08,-s*44));
const items=[];
function add(id,title,group,tags,art) {
  items.push({id,title,categories:[items.length<48?'Смайлики':'Мемы',group],tags:[tags],art});
}
const faces = [
  ['joy','Радость','dot','grin','ура счастье'],
  ['laugh','До слёз','closed','grin','ахаха смех смешно ржу',tears],
  ['love','Влюблён','heart','smile','любовь обожаю'],
  ['cool','Крутой',null,'smug','очки солнце',g(0,-7,glasses)],
  ['wink','Подмигиваю','dot:wink','smile','привет'],
  ['kiss','Целую','dot:wink','kiss','поцелуй',g(23,18,heart(),.52,-15)],
  ['shock','Шок','wide','open','удивление вау'],
  ['party','Восторг','star','grin','звезда праздник'],
  ['silly','Дурачусь','wide:wink','tongue','язык'],
  ['bashful','Смущение','closed','smile','милый',both(s=>c(s*26,8,9,pink,6))],
  ['weep','Плачу','sad','sad','грусть',both(s=>g(s*19,14,drop,.8))],
  ['rage','Злюсь','mad','sad','злость гнев','',grad('berry')],
  ['wow','Не верю','tiny','teeth','страх'],
  ['dizzy','Кругом голова','spiral','open','головокружение','',grad('lilac')],
  ['sweat','Неловко','flat','teeth','ой пот',g(32,-19,drop,1.05)],
  ['sleep','Сонный','tired','open','устал спать',g(12,21,drop,.58,-110)],
  ['dead','Без сил','dead','tongue','устал'],
  ['plead','Пожалуйста','wide','sad','умоляю',both(s=>c(s*16-3,-3,2.1,white))],
  ['blank','Без слов','dot','flat','равнодушие'],
  ['sly','Хитрый','flat:side','smug','хитрость'],
  ['devil','Чертёнок','mad','grin','рожки',p('M-39 -19Q-49 -26 -45 -45L-20 -32M39 -19Q49 -26 45 -45L20 -32',purple),grad('lilac')],
  ['angel','Ангел','closed','cat','нимб',c(0,-39,26,'none',6,ink,8)+c(0,-39,26,'none',6,yellow,4)],
  ['panic','Паника','wide','teeth','испуг',g(34,-17,drop,.85),grad('water')],
  ['sus','Подозрение','side','flat','сомнение',l('M-26 -21L-10 -25M9 -20L24 -16')],
];
for (const [id,title,eyes,m,tags,extra='',color=grad('sun')] of faces) {
  const [a,b=a] = (eyes||'').split(':');
  add(id,title,'Эмоции',tags,c(0,0,41,color,41,ink,3.8)+l('M-28 -21Q-22 -30 -14 -31',white,3)+cheeks+
    (eyes?g(-16,-7,eye[a])+g(16,-7,eye[b]):'')+g(0,14,mouth[m])+extra);
}

const hands=[
  ['like','Класс','лайк палец вверх','M-26 -4Q-11 -11 -7 -28Q-4 -46 7 -39Q14 -34 9 -12H31Q44 -9 36 2Q44 8 34 15Q37 24 28 27Q31 37 15 37L-26 31Z','M21 2H36M20 15H34M17 27H28'],
  ['peace','Победа','мир два пальца','M-25 -5L-36 -30Q-38 -45 -25 -39L-6 -9L10 -39Q23 -48 24 -32L12 -7Q32 -9 29 9Q30 40 1 41Q-29 40 -25 -5Z','M-24 -4Q-8 -20 1 7Q0 18 -10 13L-17 4M-5 24Q-2 12 13 9L6 6Q-8 -2 6 -7H18'],
  ['wave','Привет','ладонь пока','M-25 16L-41 -11Q-44 -24 -33 -20L-18 -4L-29 -31Q-30 -44 -18 -37L-7 -15L-10 -38Q-4 -48 3 -38L7 -15L11 -33Q20 -39 24 -28L21 -4Q43 -24 43 -9L29 21Q12 50 -11 35Z','M21 -4Q5 3 4 19M-43 4Q-40 20 -29 26M30 -39L41 -27'],
  ['rock','Рок','коза','M-27 4L-35 -34Q-28 -49 -20 -32L-11 -5Q-4 -17 3 -8Q10 -17 17 -6L24 -29Q34 -41 37 -24L31 12Q28 40 0 40Q-29 40 -27 4Z','M-11 -5L-9 7Q-4 17 2 8V-7M17 -5L16 4M-8 26Q-1 12 17 10Q18 0 4 1'],
  ['finger','Туда','указатель вправо','M-39 -11Q-28 -29 -5 -28H37Q49 -21 37 -13H10Q21 -6 15 1Q19 8 12 14Q13 24 -3 26H-39Z','M10 -13H-7M15 1H-5M12 14H-6'],
  ['fist','Вперёд','кулак сила','M-32 19L-37 -17Q-33 -34 -20 -27Q-11 -42 0 -30Q11 -40 19 -24Q34 -31 36 -12V12Q30 36 1 38Z','M-20 -27V-7Q-13 3 -2 -5L0 -30M-2 -5Q8 5 17 -4L19 -24M17 -4Q26 6 36 -6M-29 2H2Q11 17 -12 18'],
  ['up','Идея','палец вверх один','M-30 8Q-29 -2 -13 -1V-34Q-5 -47 2 -35V-9Q13 -16 18 -6Q34 -7 33 12Q33 41 2 41Q-26 39 -30 8Z','M2 -9V6M18 -6V7M-13 -1Q13 3 -5 14Q-14 17 -11 26'],
  ['mini-love','Для тебя','сердечко пальцы','M-23 13L-21 -1L-30 -16Q-30 -30 -20 -22L-7 -9L5 -22Q17 -26 14 -13L9 -4Q30 -5 32 12Q26 38 3 41Q-23 40 -23 13Z','M-7 -9L5 2Q12 13 1 16L-9 10M9 -4L20 11'],
];
for(const [id,title,tags,d,detail] of hands) add(id,title,'Жесты',tags,
  p(d,grad('sun'),4)+l(detail,ink,3)+ (id==='mini-love'?g(-6,-34,heart(),.61):sparkle(34,-30,.7,mint)));

const hearts=[
  ['spark-heart','Сияние',g(0,3,heart(),1.92)+sparkle(27,-28)+sparkle(-31,20,.75)],
  ['twin-heart','Два сердца',g(-13,10,heart(),1.35,-14)+g(22,-18,heart(pink),1.04,18)],
  ['crack','Разлука',g(0,0,heart(),2)+l('M0 -22L-10 -6L7 0L-3 15L1 36',ink,6)],
  ['arrow-heart','Амур',l('M-40 36L40 -34M24 -34H40V-17M-40 18V36H-23',ink,6)+g(0,0,heart(),1.51)],
  ['bandage','Заживает',g(0,0,heart(),1.93)+g(0,0,p('M-19 -8H19Q32 0 19 8H-19Q-32 0 -19 -8Z','#ffe0b0')+l('M-6 0H6M0 -5V5',rose,4),1,-30)],
  ['rainbow-heart','Внутри',g(0,0,heart(purple),2)+g(0,0,heart(mint),1.42)+g(0,0,heart(yellow),.87)],
  ['eye-heart','Люблю',g(0,0,heart(),2)+both(s=>g(14*s,-4,dot))+g(0,9,mouth.smile,.65)],
  ['fly-heart','Крылья',p('M-13 -6L-45 -24Q-49 14 -12 15M13 -6L45 -24Q49 14 12 15',white)+g(0,2,heart(),1.34)],
];
for(const [id,t,art] of hearts) add(id,t,'Сердечки','любовь сердце сердца',art);
const crown=p('M-25 -14L-12 -4L0 -19L12 -4L25 -14L20 12H-20Z',grad('sun'))+l('M-17 5H17',orange,3)+c(0,-3,4,rose);
const cake=l('M0 -34V-11',purple,6)+p('M0 -44Q-14 -27 0 -29Q14 -27 0 -44Z',yellow)+
  p('M-37 34V-8Q-37 -21 0 -21Q37 -21 37 -8V34Z',pink)+l('M-35 22H35',white,7)+
  p('M-37 -6Q-37 -18 0 -18Q37 -18 37 -6V7Q32 17 20 4Q11 18 2 4Q-9 19 -18 4Q-29 17 -37 6Z',white)+both(s=>c(s*15,-8,5,rose));
const flames=p('M0 43Q-51 36 -29 -16L-17 -2Q-22 -27 9 -43Q3 -15 20 -10L26 -24Q55 34 0 43Z',orange)+path('M0 37Q-26 32 -10 3L-2 12L5 -12Q33 28 0 37Z',yellow);
const party=[
  ['cake','Торт','день рождения',cake],
  ['present','Подарок','коробка',g(0,-18,p('M0 3C-53 0 -22 -39 0 0C22 -39 53 0 0 3Z',yellow))+
    p('M-32 -6H32V37H-32Z',rose)+p('M-37 -17H37V-1H-37Z',pink)+p('M-8 -17H8V37H-8Z',yellow)],
  ['fire','Огонь','жар круто',flames],
  ['popper','Хлопушка','конфетти',p('M-40 40L-24 -20L19 24Z',purple)+l('M-30 6L-7 29M-23 -7L6 21',yellow,7)+l('M0 0Q35 -40 31 -6M-11 -18L-7 -38',rose,5)+sparkle(14,-30,1.1)+sparkle(34,12,.9,mint)],
  ['balloons','Шарики','воздушные',both(s=>l('M'+(s*19)+' 6Q'+(s*14)+' 23 0 42')+c(s*19,-10,21,s===1?grad('water'):grad('berry'),26,ink,3.8))+c(0,-20,18,yellow,24,ink)+l('M-10 -25Q-8 -33 -4 -33',white,4)],
  ['shine','Блёстки','звезда искра',sparkle(-9,1,3.25)+sparkle(28,-27,1.35,mint)+sparkle(23,28,1.4,pink)],
  ['king','Корона','королева',g(0,7,crown,1.6)+sparkle(-26,-28,.76,rose)+sparkle(28,-30,.97,blue)],
  ['trophy','Кубок','победа приз',l('M-18 -26H-39Q-39 6 -17 6M18 -26H39Q39 6 17 6',ink,10)+l('M-18 -26H-39Q-39 6 -17 6M18 -26H39Q39 6 17 6',yellow,4)+p('M-25 -36H25Q26 10 5 13V29H20V39H-20V29H-5V13Q-26 10 -25 -36Z',grad('sun'))+g(0,-14,star,.8)],
];
for(const [id,t,tags,art] of party) add(id,t,'Праздник',tags,art);

// Character silhouettes share expressions and accessories, all without lettering.
const fur=['#ffad52','#b2b4d2','#faeee0','#ffdeac','#a4796a','#68576b'];
const face=(animal,look,mood,f,extra='')=>{
  const [a,b=a]=look.split(':');
  let head=c(0,3,36,f,31,ink,4);
  const muzzle=c(0,15,19,'#fff0dd',13);
  if(animal==='cat') head=p('M-33 -6L-33 -35L-12 -23Q0 -27 12 -23L35 -35L33 -6C60 50 -58 50 -33 -6Z',f,4)+
    both(s=>g(s*25,-21,path(s<0?'M-4 -6L6 1L-4 6Z':'M4 -6L-6 1L4 6Z',pink)))+
    l('M-10 -21L-9 -16M0 -23V-14M10 -21L9 -16','#784752',4)+l('M-27 10L-42 6M-27 15L-41 19M27 10L42 6M27 15L41 19',ink,2.4);
  if(animal==='dog') head=both(s=>g(23*s,-14,c(0,0,15,'#855036',24,ink,4),1,30*s))+head+muzzle;
  if(animal==='fox') head=p('M-33 -6L-35 -39L-9 -24H9L35 -39L33 -6L39 13Q0 54 -39 13Z',f,4)+
    path('M-35 12Q-14 3 0 16Q14 3 35 12Q0 47 -35 12Z',white);
  if(animal==='bunny') head=both(s=>g(14*s,-31,c(0,0,11,f,24,ink,4)+c(0,-4,5,pink,16),1,s*16))+head;
  if(animal==='bear'||animal==='monkey'||animal==='panda') {
    const ear=animal==='panda'?ink:f;
    head=both(s=>c(s*30,-16,13,ear,14,ink,3.5)+c(s*30,-16,7,pink))+head+
      (animal==='monkey'?path('M0 -9C-29 -42 -55 18 -5 31Q39 29 28 -6Q20 -25 0 -9Z','#ffcf9c'):
        animal==='panda'?both(s=>c(16*s,-2,13,ink,14)):muzzle);
  }
  if(animal==='frog') head=c(0,8,39,f,26,ink,4)+both(s=>c(s*17,-9,16,f,17,ink,4))+c(0,7,30,f,16);
  if(animal==='duck') head+=p('M-15 13Q0 2 15 13Q17 25 0 25Q-17 25 -15 13Z',orange);
  return head+cheeks+g(-15,-3,eye[a])+g(15,-3,eye[b])+
    (['frog','duck','monkey'].includes(animal)?'':c(0,7,animal==='dog'?6:3.4,ink,animal==='dog'?4:2.4))+
    (animal==='duck'?l('M-14 16Q0 21 14 16'):g(0,15,mouth[mood],.72))+extra;
};
const paw=(x,y,f)=>c(x,y,10,f,9,ink,3.4)+l(`M${x-3} ${y+4}v3M${x+3} ${y+4}v3`,ink,1.6);
const hat=p('M-25 5L-4 -26Q4 -32 10 -18L24 5Z',purple)+g(-4,-10,star,.45)+l('M-26 6H25',ink,9)+l('M-26 6H25',mint,4);
const mug=p('M12 -7Q32 -12 23 4Q18 10 12 7Z',white)+p('M-16 -12H15V4Q14 19 0 17Q-16 19 -16 4Z',mint)+g(0,2,heart(),.35);
const table=p('M-46 25H46V42H-46Z','#d58e60')+l('M-38 34H-6M3 32H20','#97533a',2);
const meme=(id,name,group,tags,animal,eyes,mood,index,pose,front='',behind='',decoration='')=>{
  const [x,y,k,r]=pose;
  add(id,name,group,tags+' '+({cat:'кот кошка котик',dog:'пес собака',frog:'лягушка',bunny:'заяц кролик',monkey:'обезьяна панч',bear:'медведь',panda:'панда',fox:'лиса',duck:'утка'})[animal],
    behind+g(x,y,face(animal,eyes,mood,fur[index]||index,decoration),k,r)+front);
};
meme('hood','Кот в капюшоне','Коты','окак о как задумался', 'cat','flat:side','flat',5,[0,-3,.86,0],
  p('M-34 20Q0 39 34 20L43 44H-43Z','#393956')+l('M-11 30L-8 40M11 30L8 40',white,2.5),c(0,-1,42,'#393956',44,ink,4));
meme('magic','Кот-волшебник','Коты','вжух магия чудо','cat','dot:wink','cat',0,[-5,9,.88,-6],
  g(-12,-19,hat,.9,-11)+l('M15 39L33 -9',ink,6)+g(33,-11,star,.86)+paw(18,30,fur[0])+sparkle(33,-31,.6,mint));
meme('phone','На проводе','Коты','муся алло телефон','cat','wide','open',1,[-7,1,.95,0],
  g(26,3,p('M0 -34Q22 -28 12 20Q7 39 -10 32L-9 17L0 14L1 -13L-7 -16Z',rose),1,-7)+paw(19,31,fur[1]));
meme('calm-cat','Само спокойствие','Коты','котость куки невозмутимый','cat','flat','cat',2,[0,3,1.03,5],sparkle(32,-33,.8)+sparkle(-35,29,.65,mint),'',c(-16,-5,13,'#6f483e',14)+g(-16,-3,eye.flat));
meme('punch','Обними меня','Милота','игрушка обнимашки','monkey','wide','sad',4,[-6,-10,.9,-7],
  g(13,20,face('bear','dot','cat',orange),.62,13)+paw(-7,28,fur[4])+paw(32,26,fur[4]));
meme('lion-bun','Грозный заяц','Удивление','черемша грива лев','bunny','mad','cat',3,[0,2,.81,0],'',
  Array.from({length:12},(_,i)=>g(0,3,c(0,-31,13,'#e17d3d',12,ink,3),1,i*30)).join('')+c(0,3,38,'#e17d3d',38));
meme('salad','Что на ужин','Коты','за столом салат недоумение','cat','side','open',2,[0,-9,.92,0],
  table+paw(-29,24,fur[2])+c(9,30,29,white,10,ink)+c(9,27,19,'#9bcd45',7)+c(1,24,5,rose)+c(17,26,4,rose));
meme('side-eye','Косой взгляд','Подозрение','сиба доге скепсис','fox','side','flat',0,[0,1,1,-9],'','',l('M-25 -12L-7 -16M8 -14L25 -12'));
meme('lol-cat','Не могу','Смех','ахаха ржу до слез','cat','closed','grin',0,[0,1,1,9],'','',tears);
meme('lol-frog','Хохот','Смех','ахаха смешно','frog','wink:closed','grin',mint,[0,1,.96,-9],paw(-22,28,mint)+paw(22,28,mint));
meme('gasp','Вот это да','Удивление','шок вау','dog','wide','open',3,[0,0,1,4],sparkle(-36,-30,.75)+sparkle(35,25,.75,pink));
meme('jump','Испуг','Удивление','шок паника','duck','wide','flat',yellow,[0,6,1,0],l('M-16 -29L-22 -38M0 -30V-43M14 -29L21 -39',orange,5));
meme('oops','Ой','Неловкость','стыд фейспалм','bear','flat','sad',4,[0,3,1,0],g(-12,-4,p('M-9 27L-14 -8Q-15 -25 0 -21Q12 -22 12 -8V27Z',fur[4])+l('M-5 -14V-7M3 -14V-7',ink,2),1,-35));
meme('peek','Я только гляну','Неловкость','прячусь','bunny','wide:dot','cat',2,[0,10,.89,5],p('M-44 12H44V41H-44Z',blue)+paw(-20,11,white)+paw(22,11,white));
meme('tired','Пять минут','Усталость','спать устал','panda','closed','sad',2,[0,-3,.91,-9],table+paw(-26,22,white)+g(17,21,mug,1.12),'',both(s=>g(s*16,-1,l('M-6 0Q0 4 6 0',white,2.8))));
meme('monday','Понедельник','Усталость','утро работа','cat','dead','tongue',1,[0,-6,.94,-13],table+paw(30,26,fur[1])+g(-25,22,mug,.85));
meme('corgi','Всё получилось','Восторг','ура радость собака пёс','fox','star','grin',0,[0,5,.95,0],g(0,-29,crown,.82,8));
meme('birthday','Мой день','Восторг','торт день рождения','bear','closed','grin',3,[0,-8,.88,0],g(0,25,cake,.52)+sparkle(-37,17,.6)+sparkle(35,0,.7,pink));
meme('love-bunny','Люблю','Милота','сердце любовь','bunny','closed','smile',white,[0,1,.8,0],g(0,24,heart(),1.15)+paw(-21,24,white)+paw(21,24,white));
meme('please','Ну пожалуйста','Милота','прошу умоляю','cat','wide','sad',3,[0,-5,1,0],paw(-9,33,fur[3])+paw(9,33,fur[3]),'',both(s=>c(s*16-3,1,2.3,white)));
meme('hmm','Есть сомнения','Подозрение','подозрительно хм','frog','side:flat','flat','#91d775',[0,0,1,9],paw(12,21,'#91d775'),'',
  l('M-25 -15L-6 -19M8 -15L24 -10'));
meme('detective','Проверяю','Подозрение','сыщик лупа','dog','dot:wide','flat',4,[-4,0,.96,-6],l('M26 10L39 33',ink,8)+c(11,-4,19,'#67ddee33',19,ink,5)+l('M1 -10L7 -15',white,3));
meme('fine','Всё в порядке','Спокойствие','огонь хаос горю','dog','dot','smile',3,[0,-6,.78,0],table+g(5,24,mug,.92),
  g(-28,0,flames,.54,-9)+g(26,-7,flames,.61,6));
meme('zen','Дзен','Спокойствие','пофиг отдых','cat','tired','cat',1,[0,0,.92,0],g(0,-4,glasses,.99)+g(0,28,heart(mint),.75),sparkle(29,31)+sparkle(-30,-32,.98));

const rows=[];
for(const {id,title,art} of items) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="2400" height="2400" viewBox="-50 -50 100 100" stroke-linejoin="round" stroke-linecap="round"><defs>${defs}</defs>${art}</svg>`;
  for (const [dir,size] of [['thumb',192],['print',2400]]) {
    const dest = 'public/editor-module/assets/stickers/'+dir;
    await mkdir(dest,{recursive:true});
    await sharp(Buffer.from(svg)).resize(size).webp({quality:93,alphaQuality:100}).toFile(dest+'/'+id+'.webp');
  }
  rows.push('| '+id+' | '+title+' |');
}
await writeFile('docs/editor-sticker-sources.md', [
  '# Графика конструктора','',
  'Все 72 иллюстрации сделаны для конструктора 4.0 с помощью Codex. Исходные векторные контуры нарисованы в [генераторе](../src/assets/editor-stickers/render.mjs). Внешние фотографии, шрифты и готовые стикеры в рисунках не используются. Назначение — локальная библиотека и печать на изделиях. Сторонней атрибуции нет. Идеи сюжетов перечислены в [плане](superpowers/plans/2026-12-12-constructor-creative-library.md).',
  '', 'Для сборки миниатюр и печатных оригиналов запустите `node src/assets/editor-stickers/render.mjs` из корня проекта. Существующие ID оставляйте неизменными.',
  '','| ID | Рисунок |','| --- | --- |',...rows,''
].join('\n'));
const records=items.map(({art,...record})=>'  '+JSON.stringify(record));
await writeFile('public/editor-module/src/elements/sticker-data.js',
  '// Generated by src/assets/editor-stickers/render.mjs\nexport const STICKERS = [\n'+records.join(',\n')+'\n];\n');
