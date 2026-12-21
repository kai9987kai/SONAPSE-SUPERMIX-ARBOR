# ARBOR downloads

- [Live demonstration](ARBOR-2-Live-Demo.mp4) shows a three-cell Signal Storm run on seed 87.
- [ARBOR-2 research kit](ARBOR-2-Research-Kit.zip) contains the offline lab, models, source, tests, benchmark records and the complete earlier kit.
- [ARBOR-1 research kit](ARBOR-1-Research-Kit.zip) contains the original WAYFINDER experiment and illustrated architecture guide.

The standalone [ARBOR-2 lab](../ARBOR-2.html) and [ARBOR-1 lab](../legacy/ARBOR-1.html) work locally in a JavaScript-enabled browser. For integrity checks run the following from the repository root.

~~~sh
node verify.cjs
cd downloads
sha256sum -c SHA256SUMS
~~~
