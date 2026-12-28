# Offline English embeddings

This distribution includes a quantized adaptation of [MinishLab Potion Base 8M](https://huggingface.co/minishlab/potion-base-8M/tree/bf8b056651a2c21b8d2565580b8569da283cab23). The publisher identifies the model as MIT licensed. It is an English static embedding model. The packaged data is not executable. Lab applies per-row symmetric 8-bit quantization to the original weights and keeps the WordPiece vocabulary. A local implementation normalizes text, pools token vectors and normalizes each result. It has its own vector space identifier.

For reproducibility, obtain model.safetensors and tokenizer.json from that revision and run `node scripts/model.mjs <folder>` at the repository root. The script verifies both upstream SHA-256 digests before conversion. Ordinary builds and installations require no model download.

MIT License

Copyright (c) MinishLab and contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
