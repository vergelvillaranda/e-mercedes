// Uses the existing TypeScript compiler; no additional bundler dependency.
module.exports = function transform(source) {
  const done = this.async();
  import("typescript").then(({default:ts}) => done(null, ts.transpileModule(source, {
      fileName: this.resourcePath,
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext,
        jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    }).outputText)).catch(done);
};
