/*! Adapted from Water World.

MIT License

Copyright (c) 2026 Techartist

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
*/

float field(float u, float fl, float down) {
  float ropes = flowNoise(vec2(u * 7.0 + flowSeed * 37.0, down * 1.6 + 3.0)) * 0.65 + flowNoise(vec2(u * 17.0 + 9.0 + flowSeed * 11.0, down * 3.0 + fl * 0.02)) * 0.35;
  float surge = flowNoise(vec2(u * 3.0 + 11.0 + flowSeed * 5.0, fl * 0.45));
  float threads = flowNoise(vec2(u * 46.0, fl * 1.3)) * 0.6 + flowNoise(vec2(u * 110.0 + 5.0, fl * 3.1)) * 0.4;
  return ropes * 0.60 + surge * 0.40 + (threads - 0.5) * 0.34 * mix(0.45, 1.0, down);
}
