# Vector Workbench AI · 矢量快改

Paint over an object on the current board or selected layer, then review the repair before applying it as a separate masked layer. Local compositing confines the edit to the painted area. Optional OpenRouter OAuth loads image models available to your account. It uses your OpenRouter balance.

Edit a product manual directly on the artboard. Open a PDF, change a heading, move a clipped photo or resize a group, then export your pages as an editable PDF. The browser edition processes documents on the visitor’s device.

**[Open the AI edition](https://vector-ai.zhangshuo.work/)** · [Original editor](https://vector.zhangshuo.work/) · [Download the two-page sample](https://raw.githubusercontent.com/shuoshuowa/vector-workbench/ai/examples/fold-guide.pdf) · [中文](README.md)

Use the floating AI panel to generate images or video from a prompt. Select a personal connection or unlock a hosted one with a site access code. For image generation, you can attach snapshots of the current artboard, selected layers, a drawn region or local pictures. Only the selected reference images, your prompt and generation settings are sent after confirmation. Source documents stay on your device. Upload and generation fees are separate. No service URL, credentials or model are preconfigured. See [the AI gateway guide](docs/ai.md). The Windows release on the main branch is for the original editor.

[![Vector Workbench editing the Fold F/01 manual](docs/images/workbench.png)](https://vector-ai.zhangshuo.work/)

Open the sample, switch to page two and double-click the heading. Type on the artboard, drag the text frame to reflow the paragraph, or switch to its object handles to scale the lettering. Alt-drag duplicates a selection. The layer panel supports drag-to-reorder and the inspector supports multi-object sizing, alignment and text style transfer.

**Formats.** The browser edition opens PDF, PDF-compatible AI, EPS, SVG and supported PSD files. It exports multi-page PDF and current-artboard SVG/EPS, layered RGB PSD or multi-artboard PSD. EPS outlines text. Some PSD elements rasterize. Outlined text in an input file remains a path; complex transparency, effects and unavailable fonts can affect fidelity. Illustrator can split exported PDF text into lines or font runs. Use Shift+O to arrange named artboards and the Illustrator transfer ZIP to rebuild their positions and editable gradient text in Illustrator. The separate Illustrator integration uses an installed, licensed copy of Illustrator for native AI export.

Lock or hide objects from the layer list. Use **Save project** or `Ctrl+Shift+S` to keep all artboards and hidden objects in a local `.vqproj` file. To deliver a subset, select the required artboards in the export dialog. Image ZIPs keep the original page numbers. Delivery formats omit hidden objects.

Double-click an embedded Photoshop Smart Object to edit its contents. Apply changes to update shared instances across artboards, or cancel to return. Save as a project or PSD to keep supported Smart Objects editable. Edited contents are embedded as layered PSB files. Perspective warps and multi-artboard embedded documents have limited support.

Select an image and run local background removal to create an editable grayscale layer mask. Press `B` to refine it and `X` to switch between hiding and restoring pixels. The portable app includes the inference engine and model. PSD exports preserve supported image masks as separate channels.

## Windows desktop app

Extract the entire portable ZIP, then launch **VectorWorkbench.exe** on Windows 10 or 11 x64. The editor runs offline using Microsoft Edge WebView2 Runtime. Fonts, format libraries and the example PDF are included. Export opens a native Save As dialog. To rebuild, run `pwsh -File windows/package.ps1` on Windows with Node.js 22+ and PowerShell 7.

## Run locally

With Node.js 22+:

```sh
git clone --branch ai https://github.com/shuoshuowa/vector-workbench.git
cd vector-workbench/online
npm ci --omit=optional --ignore-scripts
npm run build
npm start
```

Visit **http://127.0.0.1:4173/**. The generated `online/dist/` can be hosted as a static HTTPS site. For the Windows/Illustrator edition run `node server.cjs` at the repository root.

## Source and commercial licensing

Copyright © 2026 **shuoshuowa**. Original project code, documentation and examples are source-available under the **PolyForm Noncommercial License 1.0.0**. Commercial use requires separate written permission from the rights holder. Please describe your proposed use and distribution when you [email shuoshuowa@gmail.com](mailto:shuoshuowa@gmail.com?subject=Vector%20Workbench%20Commercial%20License).

[License](LICENSE) · [Required notice](NOTICE) · [Third-party terms](THIRD_PARTY_NOTICES.md)
