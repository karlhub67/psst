openssl rand -hex 32
pkg install openssl-tool
openssl rand -hex 32
cd ~/psst
rm -rf psst-main        # old stray copy inside the repo
unzip -o ~/storage/downloads/psst-updatedjj.zip -d /tmp/u
cp -r /tmp/u/psst-main/. .
git add -A
git commit -m "Ultimate Gift, QR, follows, people search, edits"
git push
termux-setup-storage
rm -rf ~/u && mkdir ~/u
unzip -o ~/storage/downloads/psst-updatedjj.zip -d ~/u
ls ~/u/psst-main/src/components | grep Ultimate
cd ~/psst
git status
cp -r ~/u/psst-main/. .
git status
cd ~/psst
rm -rf psst-main        # old stray copy inside the repo
unzip -o ~/storage/downloads/psst-updated.zip -d /tmp/u
cp -r /tmp/u/psst-main/. .
git add -A
git commit -m "Ultimate Gift, QR, follows, people search, edits"
git push
cd ~/psst
rm -rf psst-main        # old stray copy inside the repo
unzip -o ~/storage/downloads/Psst-updated.zip -d /tmp/u
cp -r /tmp/u/psst-main/. .
git add -A
git commit -m "Ultimate Gift, QR, follows, people search, edits"
cd @
cd ~
termux-setup-storage
rm -rf ~/u && mkdir ~/u
unzip -o ~/storage/downloads/Psst-updated.zip -d ~/u
ls ~/u/psst-main/src/components | grep Ultimate
cd ~/psst
git status
cp -r ~/u/psst-main/. .
git status
git add -A
git commit -m "Ultimate Gift, QR, follows, people search, edits"
git push
cd ~/Downloads
unzip psst-3d-gift.zip
cd psst-main
npm install        # installs three, @types/three and the Kaushan Script font
cd /path/to/your/psst        # your existing clone
rsync -av --exclude node_modules --exclude .git ~/Downloads/psst-main/ ./
git status                   # check the changed files look right
git checkout -b 3d-gift
git add -A
git commit -m "3D gift opening, record player song, Kaushan Script font"
git push -u origin 3d-gift
cd ~/Downloads/psst-main
git init
git add -A
git commit -m "Psst with 3D gift opening"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/YOUR-REPO.git
git push -u origin main
cd /path/to/your/psst        # your existing clone
rsync -av --exclude node_modules --exclude .git ~/Downloads/psst-main/ ./
git status                   # check the changed files look right
git checkout -b 3d-gift
git add -A
git commit -m "3D gift opening, record player song, Kaushan Script font"
git push -u origin 3d-gift
