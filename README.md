# universal：太陽系 · 銀河系 · 可觀測宇宙

在瀏覽器裡用同一個 3D 場景觀看太陽系、銀河系，一路縮放到可觀測宇宙，也能把時間往前、往後播放。

## 功能

- 真實比例、無縫縮放：從地球表面一路拉到可觀測宇宙，點標籤就飛過去
- 太陽系：JPL 軌道根數的行星與 21 顆主要衛星，地球日夜、雲層與城市燈光
- 恆星：太陽附近約 11 萬顆 HYG 恆星在真實 3D 位置，背景是 Gaia 全天圖
- 銀河系：依 Reid 2019 擬合的旋臂與棒，球狀星團與本星系群矮星系用真實位置
- 河外：300 Mpc 內是 2MRS 巡天的 4.3 萬個真實星系，外殼是 Planck 宇宙微波背景
- 時間軸橫跨宇宙 138 億年；面板標示目前畫面是觀測資料、擬合模型還是示意
- 中文／英文切換；每項簡化與誤差都寫在「精度與資料來源」

## 使用

線上版：<https://linzeyan.github.io/universal/>

離線：下載 `dist/index.html`，直接用瀏覽器開啟（單一檔案，不需要網路）。

操作：滑鼠拖曳旋轉、滾輪縮放、空白鍵播放／暫停、`[` `]` 調整速度。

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

| 資料                            | 出處                                                    | 授權                           |
| ------------------------------- | ------------------------------------------------------- | ------------------------------ |
| `gaia_sky.webp`                 | ESA/Gaia/DPAC，致謝 A. Moitinho                         | CC BY-SA 3.0 IGO               |
| `stars.bin`、`stars_names.json` | HYG Database v4.4（astronexus）                         | CC BY-SA 4.0                   |
| `cmb.webp`                      | ESA and the Planck Collaboration（Planck 2018 SMICA）   | CC BY-NC 3.0 IGO（僅限非商業） |
| `galaxies.bin`                  | 2MASS Redshift Survey, Huchra et al. 2012, ApJS 199, 26 | 學術目錄，引用出處             |
| `globulars.json`                | Harris 1996, AJ 112, 1487（2010 版）                    | 免費使用，註明出處             |
| `localgroup.json`               | McConnachie 2012, AJ 144, 4                             | 學術目錄，引用出處             |
| `mw_arms.json`                  | Reid et al. 2019, ApJ 885, 131                          | 論文擬合參數                   |
| `moons.json`                    | NASA/JPL-Caltech SSD                                    | NASA/JPL 公開資料              |
| `tex/`                          | Solar System Scope，基於 NASA 資料                      | CC BY 4.0                      |

`dist/index.html` 內嵌以上資料，散佈時須保留頁面內「精度與資料來源」的出處清單；因含 CC BY-NC 素材，整份檔案不可用於商業用途。
