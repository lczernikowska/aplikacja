(() => {
const W = s => s.trim().split("\n").map(l => { const [en, pl, pic] = l.split("|").map(x => x.trim()); return { en, pl, pic: pic || "" }; });
const SETS = [
  { id: "g-colours", title: "Colours – kolory", words: W(`red|czerwony|🔴
blue|niebieski|🔵
green|zielony|🟢
yellow|żółty|🟡
orange|pomarańczowy|🟠
purple|fioletowy|🟣
brown|brązowy|🟤
black|czarny|⚫
white|biały|⚪
pink|różowy|🌸`) },
  { id: "g-numbers", title: "Numbers 1–12 – liczby", words: W(`one|jeden|1️⃣
two|dwa|2️⃣
three|trzy|3️⃣
four|cztery|4️⃣
five|pięć|5️⃣
six|sześć|6️⃣
seven|siedem|7️⃣
eight|osiem|8️⃣
nine|dziewięć|9️⃣
ten|dziesięć|🔟
eleven|jedenaście|11
twelve|dwanaście|12`) },
  { id: "g-pets", title: "Pets – zwierzęta domowe", words: W(`dog|pies|🐶
cat|kot|🐱
rabbit|królik|🐰
hamster|chomik|🐹
fish|rybka|🐟
bird|ptak|🐦
mouse|mysz|🐭
turtle|żółw|🐢`) },
  { id: "g-farm", title: "Farm animals – zwierzęta na farmie", words: W(`cow|krowa|🐮
pig|świnia|🐷
horse|koń|🐴
sheep|owca|🐑
goat|koza|🐐
chicken|kurczak, kura|🐔
duck|kaczka|🦆
turkey|indyk|🦃`) },
  { id: "g-wild", title: "Wild animals – dzikie zwierzęta", words: W(`lion|lew|🦁
tiger|tygrys|🐯
elephant|słoń|🐘
monkey|małpa|🐒
giraffe|żyrafa|🦒
zebra|zebra|🦓
bear|niedźwiedź|🐻
snake|wąż|🐍
crocodile|krokodyl|🐊
frog|żaba|🐸`) },
  { id: "g-family", title: "Family – rodzina", words: W(`mum|mama|👩
dad|tata|👨
sister|siostra|👧
brother|brat|👦
grandma|babcia|👵
grandpa|dziadek|👴
baby|niemowlę, dzidziuś|👶
family|rodzina|👨‍👩‍👧‍👦`) },
  { id: "g-body", title: "My body – części ciała", words: W(`head|głowa|🙂
eye|oko|👁️
ear|ucho|👂
nose|nos|👃
mouth|usta|👄
hand|dłoń, ręka|✋
foot|stopa|🦶
leg|noga|🦵
arm|ramię, ręka|💪
tooth|ząb|🦷`) },
  { id: "g-clothes", title: "Clothes – ubrania", words: W(`T-shirt|koszulka|👕
trousers|spodnie|👖
dress|sukienka|👗
shorts|krótkie spodenki|🩳
shoes|buty|👟
socks|skarpetki|🧦
hat|czapka, kapelusz|🧢
coat|płaszcz|🧥
scarf|szalik|🧣
gloves|rękawiczki|🧤`) },
  { id: "g-food", title: "Food – jedzenie", words: W(`bread|chleb|🍞
cheese|ser|🧀
egg|jajko|🥚
milk|mleko|🥛
pizza|pizza|🍕
sandwich|kanapka|🥪
cake|ciasto, tort|🍰
ice cream|lody|🍦
soup|zupa|🍲
chocolate|czekolada|🍫`) },
  { id: "g-fruit", title: "Fruit and vegetables – owoce i warzywa", words: W(`apple|jabłko|🍎
banana|banan|🍌
orange|pomarańcza|🍊
strawberry|truskawka|🍓
grapes|winogrona|🍇
lemon|cytryna|🍋
carrot|marchewka|🥕
tomato|pomidor|🍅
potato|ziemniak|🥔
pear|gruszka|🍐`) },
  { id: "g-toys", title: "Toys – zabawki", words: W(`ball|piłka|⚽
doll|lalka|🪆
teddy bear|miś|🧸
car|samochód|🚗
kite|latawiec|🪁
robot|robot|🤖
puzzle|układanka|🧩
balloon|balon|🎈
train|pociąg|🚂
yo-yo|jo-jo|🪀`) },
  { id: "g-school", title: "School things – przybory szkolne", words: W(`book|książka|📕
pen|długopis|🖊️
pencil|ołówek|✏️
ruler|linijka|📏
scissors|nożyczki|✂️
schoolbag|tornister|🎒
crayon|kredka|🖍️
notebook|zeszyt|📓
computer|komputer|💻
paper|papier|📄`) },
  { id: "g-house", title: "My house – w domu", words: W(`house|dom|🏠
bed|łóżko|🛏️
chair|krzesło|🪑
door|drzwi|🚪
window|okno|🪟
sofa|kanapa|🛋️
bath|wanna|🛁
lamp|lampa|💡
clock|zegar|🕰️
key|klucz|🔑`) },
  { id: "g-weather", title: "Weather – pogoda", words: W(`sunny|słonecznie|☀️
rainy|deszczowo|🌧️
cloudy|pochmurno|☁️
snowy|śnieżnie|❄️
windy|wietrznie|🌬️
stormy|burzowo|⛈️
rainbow|tęcza|🌈
hot|gorąco|🥵
cold|zimno|🥶`) },
  { id: "g-transport", title: "Transport – środki transportu", words: W(`bus|autobus|🚌
car|samochód|🚗
bike|rower|🚲
plane|samolot|✈️
ship|statek|🚢
train|pociąg|🚆
taxi|taksówka|🚕
helicopter|helikopter|🚁
scooter|hulajnoga|🛴
tractor|traktor|🚜`) },
  { id: "g-feelings", title: "Feelings – uczucia", words: W(`happy|szczęśliwy|😀
sad|smutny|😢
angry|zły|😠
scared|przestraszony|😨
tired|zmęczony|😴
surprised|zaskoczony|😮
hungry|głodny|🤤
sick|chory|🤒`) },
  { id: "g-actions", title: "Actions – czynności", words: W(`run|biegać|🏃
jump|skakać|🦘
swim|pływać|🏊
sing|śpiewać|🎤
dance|tańczyć|💃
read|czytać|📖
write|pisać|✍️
sleep|spać|😴
eat|jeść|🍽️
draw|rysować|🎨`) },
  { id: "g-sports", title: "Sports and hobbies – sport i hobby", words: W(`football|piłka nożna|⚽
basketball|koszykówka|🏀
tennis|tenis|🎾
skiing|narciarstwo|⛷️
skating|łyżwiarstwo|⛸️
cycling|jazda na rowerze|🚴
painting|malowanie|🎨
music|muzyka|🎵
reading|czytanie|📚
games|gry|🎮`) },
  { id: "g-days", title: "Days of the week – dni tygodnia", words: W(`Monday|poniedziałek|PON
Tuesday|wtorek|WT
Wednesday|środa|ŚR
Thursday|czwartek|CZW
Friday|piątek|PT
Saturday|sobota|SOB
Sunday|niedziela|NDZ`) },
  { id: "g-seasons", title: "Seasons – pory roku", words: W(`spring|wiosna|🌷
summer|lato|🏖️
autumn|jesień|🍂
winter|zima|⛄
Christmas|Boże Narodzenie|🎄
Easter|Wielkanoc|🐣
birthday|urodziny|🎂
holiday|wakacje|🏝️`) },
  { id: "g-jobs", title: "Jobs – zawody", words: W(`teacher|nauczyciel|🧑‍🏫
doctor|lekarz|🧑‍⚕️
police officer|policjant|👮
firefighter|strażak|🧑‍🚒
cook|kucharz|🧑‍🍳
farmer|rolnik|🧑‍🌾
pilot|pilot|🧑‍✈️
singer|piosenkarz|🧑‍🎤`) },
  { id: "g-christmas", title: "Christmas – święta", words: W(`Christmas tree|choinka|🎄
present|prezent|🎁
Santa Claus|Mikołaj|🎅
star|gwiazda|⭐
snowman|bałwan|⛄
bell|dzwonek|🔔
candle|świeca|🕯️
reindeer|renifer|🦌
angel|anioł|👼
snow|śnieg|❄️`) },
];
SETS.push(
  { id: "bt1-01", grp: "Bugs Team 1", title: "Hello, Bugs Team! – kolory i robaczki", words: W(`blue|niebieski|🔵
green|zielony|🟢
orange|pomarańczowy|🟠
pink|różowy|🌸
purple|fioletowy|🟣
red|czerwony|🔴
white|biały|⚪
yellow|żółty|🟡
bee|pszczoła|🐝
caterpillar|gąsienica|🐛
ladybird|biedronka|🐞`) },
  { id: "bt1-02", grp: "Bugs Team 1", title: "Hello, Bugs Team! – liczby 1–10", words: W(`one|jeden|1️⃣
two|dwa|2️⃣
three|trzy|3️⃣
four|cztery|4️⃣
five|pięć|5️⃣
six|sześć|6️⃣
seven|siedem|7️⃣
eight|osiem|8️⃣
nine|dziewięć|9️⃣
ten|dziesięć|🔟`) },
  { id: "bt1-03", grp: "Bugs Team 1", title: "Unit 1: The school concert", words: W(`crayon|kredka|🖍️
notebook|zeszyt|📓
pen|długopis|🖊️
pencil|ołówek|✏️
rubber|gumka|
ruler|linijka|📏
schoolbag|tornister|🎒
book|książka|📕
colour|kolorować|🖌️
draw|rysować|🎨
read|czytać|📖
write|pisać|✍️`) },
  { id: "bt1-04", grp: "Bugs Team 1", title: "Unit 2: The magic elf", words: W(`bike|rower|🚲
car|samochód|🚗
doll|lalka|🪆
robot|robot|🤖
scooter|hulajnoga|🛴
skateboard|deskorolka|🛹
teddy bear|miś|🧸
ball|piłka|⚽
happy|szczęśliwy|😀
sad|smutny|😢`) },
  { id: "bt1-05", grp: "Bugs Team 1", title: "Unit 3: The spider's web", words: W(`head|głowa|🙂
face|twarz|😊
eyes|oczy|👀
ears|uszy|👂
nose|nos|👃
mouth|usta|👄
teeth|zęby|🦷
arms|ręce, ramiona|💪
legs|nogi|🦵
fingers|palce|🖐️
body|ciało|🧍`) },
  { id: "bt1-06", grp: "Bugs Team 1", title: "Unit 4: Run, run, run! – zwierzęta", words: W(`elephant|słoń|🐘
giraffe|żyrafa|🦒
hippo|hipopotam|🦛
lion|lew|🦁
mouse|mysz|🐭
monkey|małpa|🐒
parrot|papuga|🦜
zebra|zebra|🦓
fox|lis|🦊`) },
  { id: "bt1-07", grp: "Bugs Team 1", title: "Unit 4: Run, run, run! – czynności", words: W(`climb|wspinać się|🧗
fly|latać|🕊️
jump|skakać|🦘
run|biegać|🏃
swim|pływać|🏊
walk|chodzić|🚶`) },
  { id: "bt1-08", grp: "Bugs Team 1", title: "Unit 5: The picnic", words: W(`apple|jabłko|🍎
banana|banan|🍌
cabbage|kapusta|🥬
carrot|marchewka|🥕
cheese|ser|🧀
chicken|kurczak|🍗
ham|szynka|🥓
honey|miód|🍯
ice cream|lody|🍦
pear|gruszka|🍐
sausage|kiełbaska|🌭
tomato|pomidor|🍅
muffin|babeczka|🧁`) },
  { id: "bt1-09", grp: "Bugs Team 1", title: "Unit 6: A family pet", words: W(`mummy|mama|👩
daddy|tata|👨
sister|siostra|👧
brother|brat|👦
grandma|babcia|👵
grandpa|dziadek|👴
baby|niemowlę|👶
family|rodzina|👪
funny|zabawny|🤪
shy|nieśmiały|🙈
noisy|hałaśliwy|📢
friendly|przyjazny|🤗`) },
  { id: "bt1-10", grp: "Bugs Team 1", title: "Goodbye, Bugs Team! – wakacje", words: W(`country|wieś|🌾
lake|jezioro|🏞️
mountains|góry|⛰️
sea|morze|🌊
holiday|wakacje|🏖️
glow-worm|świetlik|✨`) },
  { id: "bt1-11", grp: "Bugs Team 1", title: "Halloween", words: W(`cat|kot|🐈‍⬛
bat|nietoperz|🦇
ghost|duch|👻
pumpkin|dynia|🎃
witch|czarownica|🧙‍♀️`) },
  { id: "bt1-12", grp: "Bugs Team 1", title: "Christmas", words: W(`bell|dzwonek|🔔
Christmas tree|choinka|🎄
Father Christmas|Święty Mikołaj|🎅
present|prezent|🎁
sleigh|sanie|🛷
star|gwiazda|⭐`) },
  { id: "bt1-13", grp: "Bugs Team 1", title: "Easter", words: W(`basket|koszyk|🧺
chick|kurczątko|🐣
Easter egg|pisanka|🥚
flowers|kwiaty|💐
rabbit|królik|🐰`) },
  { id: "bt2-01", grp: "Bugs Team 2", title: "Unit 1: Mr Beetle's new clothes – ubrania", words: W(`coat|płaszcz|🧥
jumper|sweter|🧶
shoes|buty|👟
shorts|krótkie spodenki|🩳
skirt|spódnica|
trousers|spodnie|👖
T-shirt|koszulka|👕`) },
  { id: "bt2-02", grp: "Bugs Team 2", title: "Unit 1: Mr Beetle's new clothes – pory roku i pogoda", words: W(`spring|wiosna|🌷
summer|lato|🏖️
autumn|jesień|🍂
winter|zima|⛄
cloudy|pochmurno|☁️
rainy|deszczowo|🌧️
sunny|słonecznie|☀️
snowy|śnieżnie|❄️
cold|zimno|🥶`) },
  { id: "bt2-03", grp: "Bugs Team 2", title: "Unit 2: The moon is in the river – farma", words: W(`cow|krowa|🐮
duck|kaczka|🦆
goat|koza|🐐
hen|kura|🐔
horse|koń|🐴
sheep|owca|🐑
cat|kot|🐱
farm|farma|🏡
river|rzeka|🏞️
boat|łódka|⛵`) },
  { id: "bt2-04", grp: "Bugs Team 2", title: "Unit 2: The moon is in the river – młode zwierząt", words: W(`calf|cielę|🐄
chick|kurczątko|🐥
duckling|kaczątko|🐤
foal|źrebię|🐎
kitten|kotek|🐈
lamb|jagnię|🐑
puppy|szczeniak|🐶`) },
  { id: "bt2-05", grp: "Bugs Team 2", title: "Unit 3: Ant and Grasshopper – pokoje", words: W(`bathroom|łazienka|🛁
bedroom|sypialnia|🛏️
dining room|jadalnia|🍽️
hall|przedpokój|🚪
kitchen|kuchnia|🍳
living room|salon|🛋️
toilet|toaleta|🚽`) },
  { id: "bt2-06", grp: "Bugs Team 2", title: "Unit 3: Ant and Grasshopper – meble i domy", words: W(`cupboard|szafka|🗄️
desk|biurko|
fridge|lodówka|🧊
lamp|lampa|💡
shelf|półka|📚
shower|prysznic|🚿
castle|zamek|🏰
flat|mieszkanie|🏢
houseboat|łódź mieszkalna|🛥️
treehouse|domek na drzewie|🌳`) },
  { id: "bt2-07", grp: "Bugs Team 2", title: "Unit 4: Crocodile tears – ciało i ból", words: W(`back|plecy|
neck|szyja|
toe|palec u nogi|🦶
tooth|ząb|🦷
tummy|brzuch|
finger|palec|☝️
headache|ból głowy|🤕
toothache|ból zęba|😖
earache|ból ucha|👂`) },
  { id: "bt2-08", grp: "Bugs Team 2", title: "Unit 4: Crocodile tears – jak się czuję", words: W(`bored|znudzony|🥱
hot|gorąco|🥵
cold|zimno|🥶
hungry|głodny|🤤
thirsty|spragniony|🥤
tired|zmęczony|😴`) },
  { id: "bt2-09", grp: "Bugs Team 2", title: "Unit 5: The wild wasp", words: W(`cabbage|kapusta|🥬
chips|frytki|🍟
meatballs|klopsiki|🧆
pasta|makaron|🍝
pizza|pizza|🍕
salad|sałatka|🥗
soup|zupa|🍲
tea|herbata|🍵
breakfast|śniadanie|🥣
lunch|lunch, drugie śniadanie|🥪
dinner|obiad, kolacja|🍽️
biscuits|herbatniki|🍪
apple pie|szarlotka|🥧
eggs|jajka|🥚`) },
  { id: "bt2-10", grp: "Bugs Team 2", title: "Unit 6: Holiday surprise – miejsca", words: W(`cinema|kino|🎬
funfair|wesołe miasteczko|🎡
museum|muzeum|🏛️
sports centre|centrum sportowe|🏟️
swimming pool|basen|🏊
water park|aquapark|💦
zoo|zoo|🦓
castle|zamek|🏰`) },
  { id: "bt2-11", grp: "Bugs Team 2", title: "Unit 6: Holiday surprise – czynności", words: W(`play football|grać w piłkę|⚽
ride a bike|jeździć na rowerze|🚴
roller-skate|jeździć na wrotkach|🛼
swim|pływać|🏊
walk|spacerować|🚶
sing|śpiewać|🎤
jump|skakać|🦘
run|biegać|🏃`) },
  { id: "bt2-12", grp: "Bugs Team 2", title: "Goodbye, Bugs Team! – transport", words: W(`bike|rower|🚲
boat|łódka|⛵
coach|autokar|🚌
plane|samolot|✈️
train|pociąg|🚆`) },
  { id: "bt2-13", grp: "Bugs Team 2", title: "Christmas", words: W(`light|lampka|💡
paper chain|łańcuch z papieru|🔗
snowflake|płatek śniegu|❄️
star|gwiazda|⭐
bell|dzwonek|🔔
Christmas tree|choinka|🎄`) },
  { id: "bt2-14", grp: "Bugs Team 2", title: "Carnival", words: W(`clown|klaun|🤡
dancer|tancerka|💃
monster|potwór|👾
prince|książę|🤴
princess|księżniczka|👸`) },
  { id: "bt2-15", grp: "Bugs Team 2", title: "St Valentine's Day", words: W(`card|kartka|💌
heart|serce|❤️
message|wiadomość|✉️
rose|róża|🌹
violet|fiołek|💜`) },
  { id: "bt2-16", grp: "Bugs Team 2", title: "Easter", words: W(`basket|koszyk|🧺
Easter bunny|zajączek wielkanocny|🐰
Easter chick|kurczaczek wielkanocny|🐣
Easter egg|pisanka|🥚
flowers|kwiaty|💐`) },
  { id: "bt3-01", grp: "Bugs Team 3", title: "Unit 1: On safari – zwierzęta", words: W(`kangaroo|kangur|🦘
rhino|nosorożec|🦏
cheetah|gepard|🐆
tiger|tygrys|🐯
whale|wieloryb|🐋
gorilla|goryl|🦍
shark|rekin|🦈
lizard|jaszczurka|🦎`) },
  { id: "bt3-02", grp: "Bugs Team 3", title: "Unit 1: On safari – gdzie żyją", words: W(`jungle|dżungla|🌴
desert|pustynia|🏜️
sea|morze|🌊
grasslands|sawanna, łąki|🌾
river|rzeka|🏞️`) },
  { id: "bt3-03", grp: "Bugs Team 3", title: "Unit 2: What's the matter, Tiger?", words: W(`whiskers|wąsy (u zwierzęcia)|
tongue|język|👅
teeth|zęby|🦷
wings|skrzydła|🦋
tail|ogon|
claws|pazury|🐾
sharp|ostry|🔪
strong|silny|💪
long|długi|📏
short|krótki|🤏`) },
  { id: "bt3-04", grp: "Bugs Team 3", title: "Unit 3: Talent show", words: W(`dance|tańczyć|💃
sing|śpiewać|🎤
play the guitar|grać na gitarze|🎸
make models|robić modele|🛠️
skateboard|jeździć na deskorolce|🛹
play tennis|grać w tenisa|🎾
play basketball|grać w koszykówkę|🏀
rollerblade|jeździć na rolkach|🛼
ride a bike|jeździć na rowerze|🚴
play football|grać w piłkę|⚽`) },
  { id: "bt3-05", grp: "Bugs Team 3", title: "Unit 4: My busy day – codzienne czynności", words: W(`get up|wstawać|⏰
get dressed|ubierać się|👕
have breakfast|jeść śniadanie|🥣
brush my teeth|myć zęby|🪥
go to school|iść do szkoły|🏫
have lunch|jeść lunch|🥪
have a shower|brać prysznic|🚿
go to bed|iść spać|🛏️`) },
  { id: "bt3-06", grp: "Bugs Team 3", title: "Unit 4: My busy day – zawody", words: W(`teacher|nauczyciel|🧑‍🏫
firefighter|strażak|🧑‍🚒
doctor|lekarz|🧑‍⚕️
shop assistant|sprzedawca|🛒
police officer|policjant|👮
vet|weterynarz|🐕`) },
  { id: "bt3-07", grp: "Bugs Team 3", title: "Unit 5: Let's go shopping – sklepy", words: W(`toy shop|sklep z zabawkami|🧸
bakery|piekarnia|🥖
pet shop|sklep zoologiczny|🐾
bookshop|księgarnia|📚
sweet shop|sklep ze słodyczami|🍬
shoe shop|sklep obuwniczy|👞
clothes shop|sklep odzieżowy|👗
market|targ|🧺`) },
  { id: "bt3-08", grp: "Bugs Team 3", title: "Unit 5: Let's go shopping – w mieście", words: W(`school|szkoła|🏫
hotel|hotel|🏨
hospital|szpital|🏥
post office|poczta|🏤
restaurant|restauracja|🍽️
train station|dworzec kolejowy|🚉`) },
  { id: "bt3-09", grp: "Bugs Team 3", title: "Unit 6: Going on holiday – co robimy", words: W(`taking photos|robienie zdjęć|📸
flying a kite|puszczanie latawca|🪁
having a picnic|piknik|🧺
fishing|łowienie ryb|🎣
collecting shells|zbieranie muszelek|🐚
building a sandcastle|budowanie zamku z piasku|🏰
snorkelling|nurkowanie z rurką|🤿
making a fire|rozpalanie ogniska|🔥`) },
  { id: "bt3-10", grp: "Bugs Team 3", title: "Unit 6: Going on holiday – gdzie", words: W(`beach|plaża|🏖️
mountains|góry|⛰️
forest|las|🌲
lake|jezioro|🏞️
city|miasto|🏙️
village|wieś|🏘️`) },
  { id: "bt3-11", grp: "Bugs Team 3", title: "Goodbye, Bugs Team! – na wyjazd", words: W(`backpack|plecak|🎒
suitcase|walizka|🧳
passport|paszport|🛂
camera|aparat|📷
wallet|portfel|👛
ticket|bilet|🎫
rope|lina|🪢
whistle|gwizdek|`) },
  { id: "bt3-12", grp: "Bugs Team 3", title: "Christmas", words: W(`Christmas stockings|świąteczne skarpety|🧦
turkey|indyk|🦃
Christmas pudding|świąteczny pudding|🍮
Christmas tree|choinka|🎄
lights|lampki|💡
presents|prezenty|🎁
Father Christmas|Święty Mikołaj|🎅
stars|gwiazdy|⭐`) },
  { id: "bt3-13", grp: "Bugs Team 3", title: "Pancake Day", words: W(`pancakes|naleśniki|🥞
flour|mąka|🌾
milk|mleko|🥛
butter|masło|🧈
egg|jajko|🥚
pan|patelnia|🍳
bowl|miska|🥣`) }
);
const TYPES = [["fiszki", "Fiszki", "🃏"], ["memory", "Memory", "🧠"], ["dopasuj", "Dopasuj obrazek", "🔗"], ["quiz", "Koło fortuny", "🎡"], ["literki", "Rozsypanka literowa", "🔤"]];

const THEMES = [["blue", "Niebieski"], ["space", "Kosmos"], ["meadow", "Łąka"], ["candy", "Cukierkowy"]];
const CSS = `.gm-wrap{max-width:860px;margin:0 auto 30px;user-select:none;-webkit-user-select:none;font-family:inherit}
.gm{--g1:#6d3fc0;--g2:#f2b705;position:relative;border-radius:22px;padding:12px 14px 22px;min-height:520px;color:#fff;box-shadow:0 10px 30px rgba(30,20,60,.25);overflow:hidden}
.gm:fullscreen{border-radius:0;min-height:100vh;padding:20px 28px}
.gm-th-blue{background:radial-gradient(rgba(255,255,255,.13) 2px,transparent 2.5px) 0 0/26px 26px,linear-gradient(160deg,#4aa0ff,#1f5fc4)}
.gm-th-space{background:radial-gradient(rgba(255,255,255,.55) 1px,transparent 1.5px) 0 0/37px 41px,radial-gradient(rgba(255,255,255,.3) 1px,transparent 1.5px) 13px 19px/23px 29px,linear-gradient(160deg,#2a2370,#140f3a)}
.gm-th-meadow{background:radial-gradient(rgba(255,255,255,.16) 3px,transparent 3.5px) 0 0/34px 34px,linear-gradient(170deg,#7fd36b,#2f8f4a)}
.gm-th-candy{background:radial-gradient(rgba(255,255,255,.22) 3px,transparent 3.5px) 0 0/30px 30px,linear-gradient(160deg,#ff8ac2,#ffb15c)}
.gm-hud{display:flex;align-items:center;gap:8px;margin-bottom:14px}
.gm-ttl{flex:1;font-weight:800;font-size:18px;text-shadow:0 2px 0 rgba(0,0,0,.18);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.gm-chip{background:rgba(0,0,0,.22);border-radius:999px;padding:6px 12px;font-weight:800;font-size:15px;white-space:nowrap}
.gm-ic{border:0;background:rgba(255,255,255,.22);color:#fff;border-radius:12px;width:40px;height:40px;font-size:18px;cursor:pointer;flex:none}
.gm-body{max-width:720px;margin:0 auto}
.gm-btn{border:0;border-radius:14px;padding:12px 20px;font-size:17px;font-weight:800;cursor:pointer;background:#fff;color:#2a1f40;font-family:inherit;box-shadow:0 5px 0 rgba(0,0,0,.2)}
.gm-btn.pri{background:#ffd23f;color:#2a1f40}.gm-btn:active{transform:translateY(3px);box-shadow:0 2px 0 rgba(0,0,0,.2)}.gm-btn:disabled{opacity:.5}
.gm-btn.start{font-size:26px;padding:16px 46px;background:#ffd23f}
.gm-start{text-align:center;padding:50px 10px}.gm-start .gm-big{font-size:90px;line-height:1}.gm-start h2{font-size:30px;margin:14px 0 6px;text-shadow:0 2px 0 rgba(0,0,0,.2)}.gm-start p{margin:0 0 26px;font-size:18px;opacity:.95}
.gm-pic{font-size:72px;line-height:1.1}.gm-pic.txt{font-size:34px;font-weight:800;color:#5b2fb0}
.gm-card{background:#fff;color:#2a1f40;border-radius:22px;min-height:250px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;cursor:pointer;box-shadow:0 8px 0 rgba(0,0,0,.18);padding:18px;text-align:center}
.gm-card .en{font-size:40px;font-weight:800;color:#5b2fb0}.gm-card .pl{font-size:18px;color:#6b6280}
.gm-row{display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:18px}
.gm-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}@media(max-width:520px){.gm-grid{grid-template-columns:repeat(3,1fr)}}
.gm-tile{aspect-ratio:1;border-radius:16px;border:0;font-family:inherit;cursor:pointer;display:flex;align-items:center;justify-content:center;font-size:clamp(15px,3.6vw,22px);font-weight:800;padding:4px;text-align:center;word-break:break-word;color:#fff;box-shadow:0 6px 0 rgba(0,0,0,.22);transition:transform .15s}
.gm-tile.back{font-size:clamp(24px,6vw,36px);background:#9a8f86!important;border:5px solid #f3c34a;box-shadow:0 6px 0 rgba(0,0,0,.25);color:#2a2522}
.gm-tile.open{border:5px solid #f3c34a}.gm-tile.open.w{background:#ffcf4a!important;color:#2a2522}
.gm-tile.open{background:#fff!important;color:#5b2fb0}.gm-tile.ok{background:#e8fbe9!important;color:#1d7a35;box-shadow:0 0 0 4px #57d073 inset}
.gm-tile .gm-pic{font-size:clamp(34px,9vw,56px)}
.gm-c0{background:#e5484d}.gm-c1{background:#2f80ed}.gm-c2{background:#f2a900}.gm-c3{background:#27ae60}.gm-c4{background:#9b51e0}.gm-c5{background:#f2711c}.gm-c6{background:#14a3a3}.gm-c7{background:#e0457b}
.gm-cols{display:grid;grid-template-columns:1fr 1fr;gap:14px}.gm-col{display:grid;gap:10px}
.gm-it{border:0;background:#fff;border-radius:16px;padding:10px;min-height:66px;font-size:20px;font-weight:800;color:#2a1f40;cursor:pointer;font-family:inherit;display:flex;align-items:center;justify-content:center;gap:10px;box-shadow:0 5px 0 rgba(0,0,0,.18)}
.gm-it .gm-pic{font-size:40px}.gm-it.sel{box-shadow:0 0 0 4px #ffd23f,0 5px 0 rgba(0,0,0,.18);transform:scale(1.03)}.gm-it.ok{background:#e8fbe9;color:#1d7a35;cursor:default;box-shadow:0 0 0 4px #57d073 inset}.gm-it.bad{animation:gmshake .35s;background:#ffe1e1}
.gm-it.ans{color:#fff;justify-content:flex-start;padding-left:14px}.gm-it.ans .lt{background:rgba(255,255,255,.3);border-radius:10px;width:34px;height:34px;display:inline-flex;align-items:center;justify-content:center;font-size:18px;flex:none}
.gm-it.ans.gm-c0{background:#e5484d}.gm-it.ans.gm-c1{background:#2f80ed}.gm-it.ans.gm-c2{background:#f2a900}.gm-it.ans.gm-c3{background:#27ae60}.gm-it.ans.ok{background:#27ae60!important;color:#fff;box-shadow:0 0 0 4px #fff inset}.gm-it.ans.bad{background:#9aa0aa!important}
@keyframes gmshake{25%{transform:translateX(-6px)}75%{transform:translateX(6px)}}
.gm-opts{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:16px}
.gm-wbox{position:relative;width:min(340px,86vw);margin:0 auto}.gm-wheel{width:100%;display:block;filter:drop-shadow(0 8px 0 rgba(0,0,0,.2));transition:transform 3s cubic-bezier(.15,.75,.15,1)}
.gm-wptr{position:absolute;left:-14px;top:50%;transform:translateY(-50%);width:0;height:0;border-top:18px solid transparent;border-bottom:18px solid transparent;border-left:34px solid #fff;filter:drop-shadow(2px 2px 0 rgba(0,0,0,.25))}
.gm-arrow{text-align:center;font-size:34px;line-height:1;color:#ffd23f;text-shadow:0 2px 0 rgba(0,0,0,.25)}
.gm-slots{display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin:16px 0}.gm-slot{width:44px;height:54px;border-radius:10px;background:rgba(255,255,255,.9);border-bottom:5px solid #ffd23f;display:flex;align-items:center;justify-content:center;font-size:28px;font-weight:800;color:#2a1f40}.gm-slot.sp{background:none;border:0;width:16px;color:#fff}
.gm-slots.bad{animation:gmshake .35s}.gm-slots.ok .gm-slot{background:#e8fbe9;border-color:#27ae60}
.gm-letters{display:flex;gap:8px;justify-content:center;flex-wrap:wrap}.gm-letter{width:52px;height:56px;border-radius:12px;border:0;background:#ffd23f;color:#2a1f40;font-size:28px;font-weight:800;cursor:pointer;box-shadow:0 5px 0 #b48700;font-family:inherit}.gm-letter:disabled{opacity:.25}
.gm-end{background:#fff;color:#2a1f40;border-radius:22px;max-width:420px;margin:30px auto 0;padding:26px 20px;text-align:center;box-shadow:0 8px 0 rgba(0,0,0,.18)}.gm-end .stars{font-size:50px;letter-spacing:6px}.gm-end h2{font-size:28px;margin:8px 0 14px}
.gm-res{display:flex;justify-content:center;gap:12px;margin-bottom:6px}.gm-res div{background:#f3edff;border-radius:14px;padding:10px 16px;min-width:110px}.gm-res b{display:block;font-size:26px;color:#5b2fb0}.gm-res span{font-size:13px;color:#6b6280}
.gm-msg{text-align:center;font-size:22px;font-weight:800;min-height:30px;margin-top:12px;text-shadow:0 2px 0 rgba(0,0,0,.2)}
.gm-hint{text-align:center;margin:0 0 12px;font-weight:700;text-shadow:0 1px 0 rgba(0,0,0,.2)}
.gm-below{margin-top:14px;display:grid;gap:10px}
.gm-sw{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.gm-sw>span,.gm-themes>span{font-size:13px;font-weight:700;color:#6b6280;margin-right:4px}
.gm-swb{border:2px solid #e4dcf3;background:#fff;border-radius:14px;padding:8px 12px;cursor:pointer;font-family:inherit;font-weight:700;font-size:14px;display:flex;align-items:center;gap:6px;color:#2a1f40}.gm-swb span{font-size:20px}.gm-swb.on{border-color:#6d3fc0;background:#f3edff}
.gm-themes{display:flex;gap:8px;align-items:center}.gm-thb{width:34px;height:34px;border-radius:10px;border:3px solid #fff;box-shadow:0 0 0 2px #e4dcf3;cursor:pointer}.gm-thb.on{box-shadow:0 0 0 3px #6d3fc0}`;
let cssDone = false;
const css = () => { if (cssDone) return; cssDone = true; const s = document.createElement("style"); s.textContent = CSS; document.head.appendChild(s); };
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const shuf = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
let voice = null, MUTE = false;
const pickVoice = () => { try { const v = speechSynthesis.getVoices(); voice = v.find(x => /en-GB/i.test(x.lang)) || v.find(x => /^en/i.test(x.lang)) || null; } catch (e) { } };
try { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; } catch (e) { }
const say = (t, force) => { if (MUTE && !force) return; try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.lang = voice ? voice.lang : "en-GB"; if (voice) u.voice = voice; u.rate = .85; speechSynthesis.speak(u); } catch (e) { } };
const isEmoji = p => p && !/^[A-Za-zĄĆĘŁŃÓŚŹŻąćęłńóśźż0-9 ]+$/.test(p);
const pic = (w, cls = "") => w.pic ? `<span class="gm-pic ${isEmoji(w.pic) ? "" : "txt"} ${cls}">${esc(w.pic)}</span>` : `<span class="gm-pic txt ${cls}">${esc(w.pl)}</span>`;
const stars = p => p >= .9 ? "⭐⭐⭐" : p >= .6 ? "⭐⭐" : "⭐";
const fmt = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const LS = { get(k, d) { try { return localStorage.getItem(k) || d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) { } } };

function mount(el, { words, type, title, onDone, onExit, switchable }) {
  css();
  const ws = (words || []).filter(w => w && w.en);
  let st = {}, timer = null, theme = LS.get("gm_theme", "blue");
  const T = () => TYPES.find(x => x[0] === type) || TYPES[0];
  const secs = () => st.t0 ? Math.floor(((st.t1 || Date.now()) - st.t0) / 1000) : 0;
  const stopT = () => { if (timer) clearInterval(timer); timer = null; };
  const startT = () => { stopT(); timer = setInterval(() => { if (!el.isConnected) return stopT(); const t = el.querySelector("[data-time]"); if (t) t.textContent = "⏱ " + fmt(secs()); }, 1000); };
  const hud = extra => `<div class="gm-hud">${onExit ? `<button class="gm-ic" data-g="exit" title="Wróć">✕</button>` : ""}<div class="gm-ttl">${esc(title || "")}</div>${extra || ""}${st.t0 ? `<span class="gm-chip" data-time>⏱ ${fmt(secs())}</span>` : ""}<button class="gm-ic" data-g="mute" title="Dźwięk">${MUTE ? "🔇" : "🔊"}</button><button class="gm-ic" data-g="fs" title="Pełny ekran">⛶</button></div>`;
  const below = () => `<div class="gm-below">${switchable ? `<div class="gm-sw"><span>Zmień szablon:</span>${TYPES.map(([k, l, ic]) => `<button class="gm-swb ${k === type ? "on" : ""}" data-g="type" data-t="${k}"><span>${ic}</span>${esc(l)}</button>`).join("")}</div>` : ""}<div class="gm-themes"><span>Motyw:</span>${THEMES.map(([k, l]) => `<button class="gm-thb gm-th-${k} ${k === theme ? "on" : ""}" data-g="theme" data-t="${k}" title="${esc(l)}"></button>`).join("")}</div></div>`;
  const page = (inner, extra) => { const fs = document.fullscreenElement && el.contains(document.fullscreenElement); el.innerHTML = `<div class="gm-wrap"><div class="gm gm-th-${theme}" data-stage>${hud(extra)}<div class="gm-body">${inner}</div></div>${below()}</div>`; if (fs) { const s = el.querySelector("[data-stage]"); try { s.requestFullscreen(); } catch (e) { } } };
  const pill = t => `<span class="gm-chip">${t}</span>`;
  const end = (score, max, note) => {
    st.t1 = Date.now(); stopT(); const p = max ? score / max : 1;
    st.result = { score, max, type, note: note || "", secs: secs() };
    page(`<div class="gm-end"><div class="stars">${stars(p)}</div><h2>${p >= .9 ? "Brawo!" : p >= .6 ? "Świetnie!" : "Dobra robota!"}</h2>
    <div class="gm-res">${max ? `<div><b>${score} / ${max}</b><span>wynik</span></div>` : ""}<div><b>${fmt(secs())}</b><span>czas</span></div></div>${note ? `<p style="color:#6b6280;margin:8px 0 0">${esc(note)}</p>` : ""}
    <div class="gm-row"><button class="gm-btn" data-g="again" style="box-shadow:0 0 0 2px #e4dcf3,0 5px 0 rgba(0,0,0,.12)">🔁 Zagraj ponownie</button>${onDone ? `<button class="gm-btn pri" data-g="finish">Zakończ ✓</button>` : ""}</div></div>`);
  };
  const games = {
    fiszki() {
      if (!st.list) { st.list = shuf(ws); st.i = 0; st.flip = false; }
      const w = st.list[st.i];
      page(`<div class="gm-card" data-g="flip">${pic(w)}${st.flip ? `<div class="en">${esc(w.en)}</div><div class="pl">${esc(w.pl)}</div>` : `<div class="pl">Dotknij karty, żeby ją odwrócić</div>`}</div>
      <div class="gm-row"><button class="gm-btn" data-g="prev" ${st.i ? "" : "disabled"}>←</button><button class="gm-btn" data-g="say">🔊</button><button class="gm-btn pri" data-g="next">${st.i + 1 < st.list.length ? "Dalej →" : "Koniec ✓"}</button></div>`, pill(`${st.i + 1} / ${st.list.length}`));
    },
    memory() {
      if (!st.cards) { const sel = shuf(ws).slice(0, 6); st.pairs = sel.length; st.moves = 0; st.cards = shuf(sel.flatMap((w, i) => [{ i, k: "p", w }, { i, k: "w", w }])); st.open = []; st.done = new Set(); }
      page(`<div class="gm-grid">${st.cards.map((c, n) => { const vis = st.open.includes(n) || st.done.has(c.i); return `<button class="gm-tile ${st.done.has(c.i) ? "ok" : vis ? "open" + (c.k === "w" ? " w" : "") : "back"}" data-g="card" data-n="${n}">${vis ? (c.k === "p" ? pic(c.w) : esc(c.w.en)) : n + 1}</button>`; }).join("")}</div>`, pill(`Pary ${st.done.size}/${st.pairs}`) + pill(`Ruchy ${st.moves}`));
    },
    dopasuj() {
      if (!st.rounds) { const all = shuf(ws); st.rounds = []; for (let i = 0; i < all.length; i += 5) st.rounds.push(all.slice(i, i + 5)); if (st.rounds.length > 1 && st.rounds[st.rounds.length - 1].length < 3) { const last = st.rounds.pop(); st.rounds[st.rounds.length - 1].push(...last); } st.r = 0; st.mist = 0; st.total = all.length; }
      if (!st.L) { const cur = st.rounds[st.r]; st.L = shuf(cur); st.R = shuf(cur); st.ok = new Set(); st.sel = null; }
      page(`<p class="gm-hint">Kliknij obrazek, a potem pasujące słowo.</p>
      <div class="gm-cols"><div class="gm-col">${st.L.map(w => `<button class="gm-it ${st.ok.has(w.en) ? "ok" : st.sel && st.sel.side === "L" && st.sel.en === w.en ? "sel" : ""}" data-g="pick" data-side="L" data-en="${esc(w.en)}">${pic(w)}</button>`).join("")}</div>
      <div class="gm-col">${st.R.map(w => `<button class="gm-it ${st.ok.has(w.en) ? "ok" : st.sel && st.sel.side === "R" && st.sel.en === w.en ? "sel" : ""}" data-g="pick" data-side="R" data-en="${esc(w.en)}">${esc(w.en)}</button>`).join("")}</div></div>`, pill(`Runda ${st.r + 1}/${st.rounds.length}`));
    },
    quiz() {
      if (!st.qs) { st.qs = shuf(ws).slice(0, Math.min(12, ws.length)); st.left = st.qs.map((_, i) => i); st.n = 0; st.score = 0; st.phase = "spin"; st.rot = 0; }
      const cols = ["#e5484d", "#2f80ed", "#f2a900", "#27ae60", "#9b51e0", "#f2711c", "#14a3a3", "#e0457b"];
      const N = st.qs.length, seg = 360 / N, R0 = 150;
      const pt = (ang, r) => { const t = (ang - 90) * Math.PI / 180; return [160 + r * Math.cos(t), 160 + r * Math.sin(t)]; };
      const wheel = () => `<div class="gm-wbox"><svg class="gm-wheel" viewBox="0 0 320 320" style="transform:rotate(${st.rot}deg)"><circle cx="160" cy="160" r="156" fill="#fff"/>${st.qs.map((w, i) => { const [x1, y1] = pt(i * seg, R0), [x2, y2] = pt((i + 1) * seg, R0); const used = !st.left.includes(i); const mid = (i + .5) * seg; const lab = isEmoji(w.pic) ? w.pic : (w.pic || w.pl); const [tx, ty] = pt(mid, 104);
        return `<path d="M160 160 L${x1} ${y1} A${R0} ${R0} 0 ${seg > 180 ? 1 : 0} 1 ${x2} ${y2} Z" fill="${used ? "#c9c3d6" : cols[i % cols.length]}" stroke="#fff" stroke-width="2"/><text x="${tx}" y="${ty}" transform="rotate(${mid - 90} ${tx} ${ty})" text-anchor="middle" dominant-baseline="central" font-size="${isEmoji(w.pic) ? (N > 8 ? 24 : 30) : 14}" font-weight="800" fill="#fff" ${used ? 'opacity=".45"' : ""}>${esc(lab)}</text>`; }).join("")}<circle cx="160" cy="160" r="20" fill="#fff" stroke="#e4dcf3" stroke-width="3"/></svg><div class="gm-wptr"></div></div>`;
      const chips = pill(`${st.n + 1} / ${N}`) + pill(`⭐ ${st.score}`);
      if (st.phase === "spin") { page(`${wheel()}<div class="gm-row"><button class="gm-btn pri" data-g="spin">🎡 Zakręć kołem!</button></div>`, chips); return; }
      const w = st.qs[st.cur];
      if (!st.opts) { st.mode = st.n % 2 ? "listen" : "pic"; st.opts = shuf([w, ...shuf(ws.filter(x => x.en !== w.en)).slice(0, 3)]); st.tries = 0; }
      const ab = (o, i, inner) => `<button class="gm-it ans gm-c${i}" ${st.mode === "listen" ? 'style="min-height:96px"' : ""} data-g="ans" data-en="${esc(o.en)}"><span class="lt">${"ABCD"[i]}</span>${inner}</button>`;
      page(`${st.mode === "pic" ? `<div class="gm-card" style="min-height:170px;cursor:default">${pic(w)}<div class="pl">Co to jest po angielsku?</div></div><div class="gm-opts">${st.opts.map((o, i) => ab(o, i, esc(o.en))).join("")}</div>`
        : `<div class="gm-card" style="min-height:150px" data-g="say1"><span style="font-size:64px">🔊</span><div class="pl">Posłuchaj i wybierz obrazek</div></div><div class="gm-opts">${st.opts.map((o, i) => ab(o, i, pic(o))).join("")}</div>`}
      <div class="gm-msg" data-msg></div>`, chips);
      if (st.mode === "listen") setTimeout(() => say(w.en, true), 250);
    },
    literki() {
      if (!st.list) { st.list = shuf(ws).slice(0, Math.min(10, ws.length)); st.i = 0; st.score = 0; }
      const w = st.list[st.i];
      if (!st.letters) { const chars = [...w.en].map((c, k) => ({ c, k })).filter(x => x.c !== " " && x.c !== "-"); let sh = shuf(chars); if (chars.length > 1 && sh.map(x => x.c).join("") === chars.map(x => x.c).join("")) sh = sh.reverse(); st.letters = sh; st.typed = []; st.miss = false; }
      let p = 0;
      const slots = [...w.en].map(c => { if (c === " " || c === "-") return `<span class="gm-slot sp">${c === "-" ? "-" : ""}</span>`; const k = st.typed[p++]; return `<span class="gm-slot">${k !== undefined ? esc(st.letters[k].c) : ""}</span>`; }).join("");
      page(`<div class="gm-card" style="min-height:150px;cursor:default">${pic(w)}<div class="pl">${esc(w.pl)}</div></div>
      <div class="gm-slots" data-slots>${slots}</div>
      <div class="gm-letters">${st.letters.map((l, k) => `<button class="gm-letter" data-g="let" data-k="${k}" ${st.typed.includes(k) ? "disabled" : ""}>${esc(l.c)}</button>`).join("")}</div>
      <div class="gm-row"><button class="gm-btn" data-g="back">⌫ Cofnij</button><button class="gm-btn" data-g="say">🔊</button><button class="gm-btn" data-g="hint">💡 Podpowiedź</button></div><div class="gm-msg" data-msg></div>`, pill(`${st.i + 1} / ${st.list.length}`) + pill(`⭐ ${st.score}`));
    },
  };
  const draw = () => {
    if (st.result) return;
    if (!st.started) { stopT(); return page(`<div class="gm-start"><div class="gm-big">${T()[2]}</div><h2>${esc(T()[1])}</h2><p>${ws.length} ${ws.length === 1 ? "słówko" : ws.length < 5 ? "słówka" : "słówek"}</p><button class="gm-btn start" data-g="start">▶ Start</button></div>`); }
    (games[type] || games.fiszki)();
  };
  el.onclick = e => {
    const b = e.target.closest("[data-g]"); if (!b || !el.contains(b)) return;
    const g = b.dataset.g;
    if (g === "exit") { stopT(); try { if (document.fullscreenElement) document.exitFullscreen(); } catch (x) { } return onExit && onExit(); }
    if (g === "mute") { MUTE = !MUTE; if (MUTE) try { speechSynthesis.cancel(); } catch (x) { } b.textContent = MUTE ? "🔇" : "🔊"; return; }
    if (g === "fs") { const s = el.querySelector("[data-stage]"); try { if (document.fullscreenElement) document.exitFullscreen(); else s.requestFullscreen(); } catch (x) { } return; }
    if (g === "theme") { theme = b.dataset.t; LS.set("gm_theme", theme); const s = el.querySelector("[data-stage]"); if (s) s.className = `gm gm-th-${theme}`; el.querySelectorAll(".gm-thb").forEach(x => x.classList.toggle("on", x.dataset.t === theme)); return; }
    if (g === "type") { type = b.dataset.t; stopT(); st = {}; return draw(); }
    if (g === "start") { st.started = true; st.t0 = Date.now(); startT(); return draw(); }
    if (g === "again") { st = { started: true, t0: Date.now() }; startT(); return draw(); }
    if (g === "finish") return onDone && onDone(st.result);
    if (type === "fiszki") {
      const w = st.list[st.i];
      if (g === "flip") { st.flip = !st.flip; if (st.flip) say(w.en); return draw(); }
      if (g === "say") return say(w.en, true);
      if (g === "prev") { st.i--; st.flip = false; return draw(); }
      if (g === "next") { if (st.i + 1 >= st.list.length) return end(st.list.length, st.list.length, "Wszystkie fiszki przejrzane."); st.i++; st.flip = false; return draw(); }
    }
    if (type === "memory" && g === "card") {
      const n = +b.dataset.n, c = st.cards[n];
      if (st.lock || st.done.has(c.i) || st.open.includes(n)) return;
      st.open.push(n); if (c.k === "w") say(c.w.en);
      if (st.open.length === 2) {
        st.moves++; const [a, d] = st.open.map(x => st.cards[x]);
        if (a.i === d.i) { st.done.add(a.i); st.open = []; say(a.w.en); if (st.done.size === st.pairs) { draw(); return setTimeout(() => end(st.pairs, st.pairs, `Ruchy: ${st.moves}`), 700); } }
        else { st.lock = true; setTimeout(() => { st.open = []; st.lock = false; draw(); }, 1000); }
      }
      return draw();
    }
    if (type === "dopasuj" && g === "pick") {
      const en = b.dataset.en, side = b.dataset.side; if (st.ok.has(en)) return;
      if (!st.sel || st.sel.side === side) { st.sel = { side, en }; if (side === "R") say(en); return draw(); }
      if (st.sel.en === en) { st.ok.add(en); say(en); st.sel = null; draw();
        if (st.ok.size === st.L.length) { if (st.r + 1 < st.rounds.length) { setTimeout(() => { st.r++; st.L = null; draw(); }, 600); } else setTimeout(() => end(Math.max(0, st.total - st.mist), st.total, st.mist ? `Pomyłki: ${st.mist}` : "Bez pomyłek!"), 600); }
        return; }
      st.mist++; st.sel = null; b.classList.add("bad"); setTimeout(draw, 400); return;
    }
    if (type === "quiz") {
      const w = st.qs[st.cur];
      if (g === "spin") { const N = st.qs.length, seg = 360 / N; const j = st.left[Math.floor(Math.random() * st.left.length)]; const c = (j + .5) * seg + (Math.random() - .5) * seg * .6; const cur = ((st.rot % 360) + 360) % 360; st.rot += 1440 + (((270 - c - cur) % 360) + 360) % 360; st.cur = j; const wh = el.querySelector(".gm-wheel"); if (wh) wh.style.transform = `rotate(${st.rot}deg)`; b.disabled = true; setTimeout(() => { st.phase = "q"; st.opts = null; draw(); }, 3200); return; }
      if (g === "say1") return say(w.en, true);
      if (g === "ans") {
        const m = el.querySelector("[data-msg]");
        if (b.dataset.en === w.en) { b.classList.add("ok"); if (!st.tries) st.score++; m.textContent = st.tries ? "Dobrze!" : "Super! ⭐"; say(w.en); el.querySelectorAll("[data-g=ans]").forEach(x => x.disabled = true);
          setTimeout(() => { st.left = st.left.filter(x => x !== st.cur); st.n++; if (!st.left.length) return end(st.score, st.qs.length); st.phase = "spin"; st.opts = null; draw(); }, 1300); }
        else { st.tries++; b.classList.add("bad"); b.disabled = true; m.textContent = "Spróbuj jeszcze raz!"; }
        return;
      }
    }
    if (type === "literki") {
      const w = st.list[st.i];
      if (g === "say") return say(w.en, true);
      if (g === "back") { st.typed.pop(); return draw(); }
      if (g === "hint") { st.miss = true; const need = [...w.en].filter(c => c !== " " && c !== "-"); const next = need[st.typed.length]; const k = st.letters.findIndex((l, i) => l.c === next && !st.typed.includes(i)); if (k >= 0) st.typed.push(k); draw(); return check(); }
      if (g === "let") { st.typed.push(+b.dataset.k); draw(); return check(); }
    }
    function check() {
      const w = st.list[st.i]; const need = [...w.en].filter(c => c !== " " && c !== "-");
      if (st.typed.length < need.length) return;
      const got = st.typed.map(k => st.letters[k].c).join("");
      const sl = el.querySelector("[data-slots]"), m = el.querySelector("[data-msg]");
      if (got.toLowerCase() === need.join("").toLowerCase()) { if (!st.miss) st.score++; sl.classList.add("ok"); m.textContent = "Brawo! ⭐"; say(w.en);
        setTimeout(() => { if (st.i + 1 >= st.list.length) return end(st.score, st.list.length); st.i++; st.letters = null; draw(); }, 1200); }
      else { st.miss = true; sl.classList.add("bad"); m.textContent = "Ups! Spróbuj jeszcze raz."; setTimeout(() => { st.typed = []; draw(); }, 900); }
    }
  };
  draw();
}
const enc = o => { const b = new TextEncoder().encode(JSON.stringify(o)); let s = ""; b.forEach(x => s += String.fromCharCode(x)); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
const dec = s => { const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/")); return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0)))); };
window.PE_GRY = { SETS, TYPES, mount, say, enc, dec };
})();
