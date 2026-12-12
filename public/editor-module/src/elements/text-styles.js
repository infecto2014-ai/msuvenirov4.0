import { textStyleProps } from './text.js';

// Effects in millimetres at 20 mm. Secondary colors are for dark products.
const groups = {
  'Минимализм': [
    ['Воздух','Manrope',400,'24252c','fffaf2',.12],
    ['Точка','Golos Text',700,'242424','ffffff',-.03],
    ['Тишина','Poiret One',400,'43374c','e5def9',.06],
    ['Моно','Roboto Condensed',400,'252d3b','daeaff',.18],
    ['Строка','Jost',400,'125f56','b4f8e1',.03],
    ['Баланс','Inter',700,'6a382e','ffceb9',.09],
  ],
  'Современные': [
    ['Импульс','Unbounded',700,'2944ed','89b4ff',-.03],
    ['Блок','Dela Gothic One',400,'16161a','edff58',-.02,0,0,'fa6041',1],
    ['Волна','Geologica',700,'07665a','64ffc3',.01,17],
    ['Ритм','Montserrat',700,'bd205b','ff93ce',.13,0,0,null,0,true],
    ['Сигнал','Rubik Mono One',400,'5526ad','cdfc38',-.05],
    ['Сдвиг','Jost',700,'171d1d','fafafa',.02,0,0,'1acbbc',1.25],
  ],
  'Декоративные': [
    ['Зефир','Rubik Bubbles',400,'ed5667','ff7788',.01,0,1.3,'ba3256',.8],
    ['Конфетти','Rubik Doodle Shadow',400,'5b26bb','cfadff',.02,9],
    ['Наклейка','Marmelad',400,'1855f5','1855f5',.03,0,2,'181638',1.3],
    ['Искры','Ruslan Display',400,'c03c00','ffc355',.08,21],
    ['Облако','Comfortaa',700,'5c41b1','beafff',.02,-10,.6,'df9bfc',.75],
    ['Контур','Rampart One',400,'25303d','e7fcff',.04],
  ],
  'От руки': [
    ['Записка','Caveat',700,'243d9e','adc9ff',.01,7],
    ['Автограф','Marck Script',400,'342320','ffe4dc',0],
    ['Открытка','Pacifico',400,'a52547','ffb1bc',.01,0,.7,'edab76',.8],
    ['Улыбка','Shantell Sans',700,'086448','abffb4',.03,-19],
    ['Скетч','Neucha',400,'182b3d','9fe5ff',.06,0,0,'ffbc00',.7],
    ['Письмо','Bad Script',400,'80234d','ffaed2',.04],
  ],
  'Элегантные': [
    ['Обложка','Literata',400,'732136','ffe0e4',.04],
    ['Шёлк','Cormorant Garamond',400,'50255c','f8cdff',.02,0,0,null,0,true],
    ['Поэма','Playfair Display',700,'203445','ebf6ff',-.015],
    ['Дата','Prata',400,'775323','f7cd8d',.2],
    ['Атлас','Yeseva One',400,'175343','cef7d3',.03,12],
    ['Приглашение','Great Vibes',400,'815521','ffdd98',0],
  ],
  'Уличные и игровые': [
    ['Аркада','Press Start 2P',400,'fff9da','fff9da',0,0,1.3,'171634',1.5],
    ['Спрей','Rubik Spray Paint',400,'dc3610','ff7c54',.02],
    ['Трибуна','Oswald',700,'1e2949','ffffff',.08,25,.5,'ff593e',1],
    ['Джойстик','Rubik Glitch',400,'271069','d2ff48',0,0,0,'da42c3',-.85],
    ['Орбита','Tektur',700,'094fd0','55e7fe',.12,0,0,null,0,true],
    ['Дубль','Russo One',400,'181818','e7fd31',.02,0,.7,'7b57ff',1.75],
  ],
};

export const TEXT_STYLES = Object.entries(groups).flatMap(([group,rows]) =>
  rows.map(([title,font,weight,light,dark,spacing,curve=0,strokeWidth=0,shade,offset,italic=false]) => ({
    id:title, title, categories:[group], tags:[font],
    props:{font,weight,size:20,italic,spacing,curve,strokeWidth,stroke:title==='Аркада'?'#171634':'#ffffff',
      fill:'#'+light, shadow:shade ? {color:'#'+shade,dx:offset,dy:Math.abs(offset),opacity:1} : null},
    darkProps:{fill:'#'+dark},
  })));

export function stylePatch(style, e, dark) {
  const props = textStyleProps(style, e.size);
  if (dark) Object.assign(props,style.darkProps);
  if (e.text.includes('\n')) props.curve = 0;
  return props;
}
