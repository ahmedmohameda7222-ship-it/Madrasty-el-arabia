import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
const read=path=>readFileSync(new URL(`../../${path}`,import.meta.url),'utf8');
const bytes=path=>readFileSync(new URL(`../../${path}`,import.meta.url));
function pngSize(path){const b=bytes(path);assert.equal(b.toString('hex',0,8),'89504e470d0a1a0a');return [b.readUInt32BE(16),b.readUInt32BE(20)];}
test('U28/U29/U31 existing approved school identity assets are valid, distinct and decorative',()=>{
const manifest=JSON.parse(read('apps/web/public/manifest.webmanifest'));
assert.equal(manifest.display,'standalone');
for(const icon of manifest.icons){const size=icon.sizes.split('x').map(Number);assert.deepEqual(pngSize('apps/web/public'+icon.src),size);}
assert.deepEqual(pngSize('apps/web/public/school-180.png'),[180,180]);
assert.deepEqual(pngSize('apps/android/app/src/main/res/drawable-nodpi/school_seal.png'),[192,192]);
assert.match(read('apps/android/app/src/main/AndroidManifest.xml'),/android:icon="@mipmap\/school_launcher"/);
assert.deepEqual(bytes('apps/web/public/school-192.png'),bytes('apps/android/app/src/main/res/drawable-nodpi/school_seal.png'));
assert.match(read('apps/android/app/src/main/res/mipmap-anydpi-v26/school_launcher.xml'),/<adaptive-icon[\s\S]*school_launcher_foreground/);
assert.deepEqual(pngSize('apps/android/app/src/main/res/drawable-nodpi/school_launcher_foreground.png'),[432,432]);
const roles=['admin','teacher','guardian'];const art=roles.map(role=>read(`apps/web/public/notebook-${role}.svg`));assert.equal(new Set(art).size,3);
for(const role of roles)assert.deepEqual(pngSize(`apps/android/app/src/main/res/drawable-nodpi/notebook_${role}.png`),[360,420]);
assert.match(read('apps/web/src/ui/RoleHero.tsx'),/notebook-\$\{persona\}\.svg.*alt=""/);
assert.match(read('apps/android/app/src/main/java/de/madrasty/app/ui/RoleHero.kt'),/R.drawable.notebook_admin/);
});
test('U08/U09/U33/U34 existing authorized shell supplies responsive navigation, selected and descriptive state',()=>{
const shell=read('apps/web/src/ui/Shell.tsx'),css=read('apps/web/src/app/school.css'),polish=read('apps/web/src/app/native-polish.css'),native=read('apps/android/app/src/main/java/de/madrasty/app/ui/SchoolShell.kt');
assert.match(shell,/contextualBack && <div className="school-header-context"/);
assert.match(shell,/settingsHref&&|settingsHref \&\&/);
assert.match(shell,/aria-current=\{\(!onProfile\|\|guardian\)\&\&selected/);
assert.match(shell,/aria-describedby=\{tab==="messages"\&\&unreadMessages>0\?/);
assert.match(polish,/data-contextual-back="true".*\.brand \{ display: none; \}/);
assert.match(css,/@media \(min-width: 960px\)[\s\S]*?\.school-nav \{ display: flex; flex-direction: column/);
assert.match(native,/maxWidth >= 600.dp/);assert.match(native,/NavigationRailItem/);assert.match(native,/BadgedBox/);
});
