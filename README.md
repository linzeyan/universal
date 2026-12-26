# universal：太陽系 · 銀河系 · 可觀測宇宙

在瀏覽器裡用同一個 3D 場景觀看太陽系、銀河系，一路縮放到可觀測宇宙，也能把時間往前、往後播放。

## 功能

- 真實比例、無縫縮放：從地球表面一路拉到可觀測宇宙
- 309 個天體點了就飛過去看介紹：188 顆中外名星（二十八宿、北斗、南斗、牛郎織女、最亮的 21 顆、奇特的星）、太陽、行星與衛星、彗星、小行星、星際訪客、流星雨、黑洞、客星與超新星遺跡、星團與星系；其中 297 個附真實照片，可再放大
- 4 個黑洞：人馬座 A*、天鵝座 X-1、蓋亞 BH1、M87*，黑影與被彎曲的星光照廣義相對論逐像素計算，可看伴星、吸積盤與噴流
- 彗星可以看彗尾與軌道，流星雨可以看地球穿過流星體群
- 「找星星」依類別瀏覽，也能用中文名、英文名、星座或編號搜尋
- 太陽系：JPL 軌道根數的行星、21 顆主要衛星與 48 顆彗星和小天體，地球日夜、雲層與城市燈光
- 恆星：太陽附近約 11 萬顆 HYG 恆星在真實 3D 位置，背景是 Gaia 全天圖
- 銀河系：依 Reid 2019 擬合的旋臂與棒，球狀星團與本星系群矮星系用真實位置
- 河外：300 Mpc 內是 2MRS 巡天的 4.3 萬個真實星系，外殼是 WMAP 宇宙微波背景
- 時間軸橫跨宇宙 138 億年；面板標示目前畫面是觀測資料、擬合模型還是示意
- 中文／英文切換；每項簡化與誤差都寫在「精度與資料來源」

## 使用

線上版：<https://linzeyan.github.io/universal/>

離線：到 [Releases](https://github.com/linzeyan/universal/releases/latest) 下載 HTML 檔，直接用瀏覽器開啟（單一檔案，不需要網路）。

操作：滑鼠拖曳旋轉、滾輪縮放、點星星或標籤看介紹、`/` 搜尋、空白鍵播放／暫停、`[` `]` 調整速度。

## 開發

需要 Node 22 與 pnpm。

```sh
make setup   # 安裝依賴
make run     # 開發伺服器
make build   # 輸出 dist/index.html
make check   # 推送前檢查
```

## 資料來源與授權

`src/data/` 內的資料各自依原始授權散佈，與程式碼的授權分開：

| 資料               | 出處                                                    | 授權                                |
| ------------------ | ------------------------------------------------------- | ----------------------------------- |
| `gaia_sky.webp`    | ESA/Gaia/DPAC，致謝 A. Moitinho                         | CC BY-SA 3.0 IGO                    |
| `stars.bin`        | HYG Database v4.4（astronexus）                         | CC BY-SA 4.0                        |
| `famous.json`      | HYG v4.4；半徑、質量、溫度為維基百科引用的論文數值      | CC BY-SA 4.0                        |
| `smallbodies.json` | NASA/JPL-Caltech（Horizons、Small-Body Database）       | NASA/JPL 公開資料                   |
| `photos/`          | Wikimedia Commons，每張的作者與授權在 `photos.json`     | 公有領域、CC0、CC BY、CC BY-SA、FAL |
| `cmb.webp`         | NASA / LAMBDA Archive Team（WMAP 九年 ILC 全天圖）      | NASA 公開資料                       |
| `galaxies.bin`     | 2MASS Redshift Survey, Huchra et al. 2012, ApJS 199, 26 | 學術目錄，引用出處                  |
| `globulars.json`   | Harris 1996, AJ 112, 1487（2010 版）                    | 免費使用，註明出處                  |
| `localgroup.json`  | McConnachie 2012, AJ 144, 4                             | 學術目錄，引用出處                  |
| `mw_arms.json`     | Reid et al. 2019, ApJ 885, 131                          | 論文擬合參數                        |
| `moons.json`       | NASA/JPL-Caltech SSD                                    | NASA/JPL 公開資料                   |
| `tex/`             | Solar System Scope，基於 NASA 資料                      | CC BY 4.0                           |

`dist/index.html` 內嵌以上資料，散佈時須保留頁面內「精度與資料來源」的出處清單。

## 贊助

贊助完全自願，不會解鎖任何功能。除了 Ko-fi，也可以用 [USDT 或 BTC](https://linzeyan.github.io/zh-tw/support/)。

<a href="https://ko-fi.com/C7A32D2NFU"><img height="36" src="https://storage.ko-fi.com/cdn/kofi6.png?v=6" alt="Buy Me a Coffee at ko-fi.com"></a>
