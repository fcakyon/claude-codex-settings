import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { audit, maskSwift } from "../scripts/swiftui-audit.mjs";

const CLI = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../scripts/swiftui-audit.mjs");
const PACKAGE_MACOS_14 = 'let package = Package(name: "App", platforms: [.macOS(.v14)], targets: [])\n';

// Fixtures live under a hidden directory to prove that only paths inside the scan root decide skipping.
function fixture(t, files) {
  const root = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "swiftui-audit-")), ".hidden", "App");
  t.after(() => fs.rmSync(path.dirname(path.dirname(root)), { recursive: true, force: true }));
  for (const [rel, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), content);
  }
  return root;
}

function run(t, swift, { packageSwift = PACKAGE_MACOS_14, extra = {} } = {}) {
  const root = fixture(t, { "Package.swift": packageSwift, "Sources/App/View.swift": swift, ...extra });
  return audit({ paths: [path.join(root, "Sources/App")] });
}

const hits = (result) => result.findings.map((f) => `${f.line}:${f.rule}`);

test("maskSwift hides comments and string contents but keeps code, quotes and line count", () => {
  const src = [
    'let a = "x.foregroundColor(y)" // .cornerRadius(4)',
    '/* outer /* nested */ ForEach(x.indices) */ let b = #"raw \\(no) "quote""#',
    'let c = "\\(f("inner.animation(.x)")) tail"',
    'let d = """',
    "  .background(Circle())",
    '  """',
  ].join("\n");
  const masked = maskSwift(src);
  assert.equal(masked.split("\n").length, src.split("\n").length);
  for (const hidden of ["foregroundColor", "cornerRadius", "ForEach", "raw", "inner", "Circle", "tail"]) {
    assert.ok(!masked.includes(hidden), hidden);
  }
  for (const kept of ["let a =", "let b =", "let c =", "let d =", '"""']) assert.ok(masked.includes(kept), kept);
});

test("index-identity flags positional ForEach identity and skips element ids, ranges and loops", (t) => {
  const result = run(
    t,
    `struct V: View {
  let items: [Item]
  var body: some View {
    ForEach(items.indices, id: \\.self) { i in Text(items[i].name) }
    ForEach(Array(items.enumerated()), id: \\.offset) { _, item in Text(item.name) }
    ForEach(Array(items.enumerated()), id: \\.element.id) { i, item in Text(item.name) }
    ForEach(0..<4) { i in Text("\\(i)") }
    ForEach(0..<items.count, id: \\.self) { i in Text(items[i].name) }
    ForEach(items) { item in Text(item.name) }
  }
  func layout() { for index in items.indices {} ; for (i, s) in items.enumerated() {} }
}
`,
  );
  assert.deepEqual(hits(result), ["4:index-identity", "5:index-identity", "8:index-identity"]);
  assert.ok(result.findings.every((f) => f.confidence === "review" && /Needs human context/.test(f.next)));
  assert.match(result.findings[1].next, /ForEach\(Array\(items\.enumerated\(\)\), id: \\\.element\.id\)/);
});

test("text-concatenation reports one finding per + chain and absorbs its foregroundColor", (t) => {
  const result = run(
    t,
    `struct V: View {
  var body: some View {
    (Text(a ? "Turn on " : "Drag ") + Text("Alim").bold().foregroundColor(.primary)
        + Text(" to allow ")
        + Text(list).foregroundColor(.primary))
        .font(.body)
    Text("Folder: " + folderName)
    Text("\\(count + 1) items")
    Text(verbatim: "id-" + raw)
    Text(n + 1 > 0 ? "a" : "b")
    let total = a + b
  }
}
`,
  );
  assert.deepEqual(hits(result), ["3:text-concatenation", "7:text-concatenation"]);
  assert.match(result.findings[0].problem, /^4 Text values/);
  assert.deepEqual(result.findings.map((f) => f.confidence), ["review", "review"]);
  assert.match(result.findings[0].next, /Replace foregroundColor with foregroundStyle/);
});

test("view-argument-overload flags built-in and project views, not styles or closures", (t) => {
  const result = run(
    t,
    `struct Rim<S: InsettableShape>: View { var body: some View { EmptyView() } }
struct Glow: ShapeStyle {}
struct V: View {
  var body: some View {
    Image("a")
      .background(Circle().fill(.red))
      .overlay(Rim(shape: Capsule()).shadow(radius: 2), alignment: .top)
      .background(.red)
      .background(Color.clear)
      .background(Glow())
      .background(Brand.surface, in: RoundedRectangle(cornerRadius: 8))
      .overlay(alignment: .top) { Circle() }
      .mask { Circle() }
      .background(pillBackground)
    let s = Brand.background(Circle())
  }
}
`,
  );
  assert.deepEqual(hits(result), ["6:view-argument-overload", "7:view-argument-overload"]);
  assert.match(result.findings[1].next, /\.overlay\(alignment: \.top\) \{ Rim\(shape: Capsule\(\)\)\.shadow\(radius: 2\) \}/);
});

test("modifier rules skip labels, implicit members and bindings", (t) => {
  const swift = `struct V: View {
  @State private var x = 0
  var body: some View {
    Text("a")
      .foregroundColor(.red)
      .cornerRadius(8)
      .animation(.easeIn)
      .onChange(of: x) { value in print(value) }
      .onChange(of: x) { _, value in print(value) }
      .onChange(of: x, initial: true) { print(x) }
      .onChange(of: x) { print(x) }
      .onChange(of: x) { login() }
      .onChange(of: x) { begin = true }
      .animation(.smooth) { $0.opacity(0.5) }
      .animation(.easeIn, value: x)
      .transition(.opacity.animation(.easeIn))
    TimelineView(.animation(minimumInterval: 0.1)) { _ in EmptyView() }
    Toggle("t", isOn: $flag.animation(.spring))
    RoundedRectangle(cornerRadius: 4)
    Editor(onChange: save)
  }
}
`;
  const modern = run(t, swift);
  assert.deepEqual(hits(modern), [
    "5:foreground-color",
    "6:corner-radius-modifier",
    "7:animation-without-value",
    "8:onchange-single-parameter",
  ]);
  assert.match(modern.findings[1].next, /\.clipShape\(\.rect\(cornerRadius: 8\)\)/);

  const legacy = run(t, swift, { packageSwift: 'let package = Package(name: "A", platforms: [.iOS(.v16)])\n' });
  assert.deepEqual(hits(legacy), ["5:foreground-color", "6:corner-radius-modifier", "7:animation-without-value"]);
  assert.match(legacy.findings[1].next, /\.clipShape\(RoundedRectangle\(cornerRadius: 8\)\)/);
});

test("cornerRadius retains an explicit antialiasing choice", (t) => {
  const swift = 'struct V: View { var body: some View { Text("x").cornerRadius(8, antialiased: false) } }';
  const modern = run(t, swift);
  assert.match(modern.findings[0].next, /\.clipShape\(\.rect\(cornerRadius: 8\), style: FillStyle\(antialiased: false\)\)/);
  const legacy = run(t, swift, { packageSwift: 'let package = Package(name: "A", platforms: [.iOS(.v16)])\n' });
  assert.match(legacy.findings[0].next, /\.clipShape\(RoundedRectangle\(cornerRadius: 8\), style: FillStyle\(antialiased: false\)\)/);
});

test("state-not-private flags only non-private view state", (t) => {
  const result = run(
    t,
    `struct V: View {
  @State var count = 0
  @StateObject var model = Model()
  @State private var ok = 0
  @State private(set) var other = 0
  var body: some View { EmptyView() }
}
`,
  );
  assert.deepEqual(hits(result), ["2:state-not-private", "3:state-not-private"]);
});

test("deployment target comes from an Xcode project, and a missing target is stated in the next action", (t) => {
  const swift = "struct V: View { var body: some View { Text(\"a\").foregroundColor(.red) } }\n";
  const pbx = "buildSettings = { IPHONEOS_DEPLOYMENT_TARGET = 14.0; }; buildSettings = { IPHONEOS_DEPLOYMENT_TARGET = 17.0; };";
  const xcode = fixture(t, { "App.xcodeproj/project.pbxproj": pbx, "App/V.swift": swift });
  assert.deepEqual(audit({ paths: [path.join(xcode, "App")] }).findings, []);

  const unknown = fixture(t, { ".git/HEAD": "", "Sources/V.swift": swift });
  const [finding] = audit({ paths: [path.join(unknown, "Sources")] }).findings;
  assert.match(finding.next, /Deployment target not found, so confirm it is at least iOS 15/);
});

test("test and build artifacts are skipped unless tests are requested", (t) => {
  const bad = 'struct V: View { var body: some View { Text("a").cornerRadius(2) } }\n';
  const root = fixture(t, {
    "Package.swift": PACKAGE_MACOS_14,
    "Sources/App/SelfTest.swift": bad,
    "Tests/AppTests/ViewTests.swift": bad,
    "Sources/App/SnapshotTests.swift": bad,
    ".build/checkouts/Dep/V.swift": bad,
    "DerivedData/V.swift": bad,
  });
  const files = (r) => r.findings.map((f) => path.relative(root, f.file)).sort();
  assert.deepEqual(files(audit({ paths: [root] })), ["Sources/App/SelfTest.swift"]);
  assert.deepEqual(files(audit({ paths: [root], includeTests: true })), [
    "Sources/App/SelfTest.swift",
    "Sources/App/SnapshotTests.swift",
    "Tests/AppTests/ViewTests.swift",
  ]);
});

test("CLI prints JSON, honors --target and uses exit codes 0, 1 and 2", (t) => {
  const root = fixture(t, { "V.swift": 'struct V: View { var body: some View { Text("a").cornerRadius(2) } }\n' });
  const cli = (...args) => spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8" });

  const found = cli(root, "--json", "--target", "ios=16");
  assert.equal(found.status, 1);
  const json = JSON.parse(found.stdout);
  assert.deepEqual(json.target.platforms, { ios: [16] });
  assert.equal(json.findings[0].rule, "corner-radius-modifier");

  const clean = fixture(t, { "V.swift": 'struct V: View { var body: some View { Text("a") } }\n' });
  const ok = cli(clean, "--target=macos=14");
  assert.equal(ok.status, 0);
  assert.match(ok.stdout, /0 findings/);

  assert.equal(cli("--target", "linux=1", root).status, 2);
  assert.equal(cli(path.join(root, "missing")).status, 2);
});

test("nsevent-property-mismatch flags unguarded event reads across mixed monitor masks", (t) => {
  const result = run(
    t,
    `import AppKit
final class C {
  func install() {
    _ = NSEvent.addLocalMonitorForEvents(matching: [.leftMouseDown, .rightMouseDown, .keyDown]) { event in
      _ = event.keyCode
      return event
    }
    _ = NSEvent.addLocalMonitorForEvents(matching: [.keyDown, .flagsChanged]) { event in
      _ = event.characters
      return event
    }
    _ = NSEvent.addLocalMonitorForEvents(matching: [.leftMouseDown, .keyDown]) { event in
      _ = event.clickCount
      return event
    }
    _ = NSEvent.addLocalMonitorForEvents(matching: .any) { event in
      _ = event.clickCount
      return event
    }
    _ = NSEvent.addLocalMonitorForEvents(matching: [.scrollWheel, .leftMouseDown]) { event in
      _ = event.scrollingDeltaY
      return event
    }
    _ = NSEvent.addGlobalMonitorForEvents(matching: [.leftMouseDown, .keyDown], handler: { event in
      _ = event.keyCode
    })
    _ = NSEvent.addLocalMonitorForEvents(matching: [.leftMouseDown, .keyDown]) { event in
      if event.type == .leftMouseDown { _ = event.keyCode }
      let badOr = event.type == .keyDown || event.keyCode == 53
      if event.type == .keyDown { print("key") } else { _ = event.keyCode }
      switch event.type {
      case .keyDown: break
      default: _ = event.keyCode
      }
      _ = badOr
      return event
    }
    _ = NSEvent.addLocalMonitorForEvents(matching: [.leftMouseDown, .keyDown]) {
      _ = $0.keyCode
      return $0
    }
    _ = NSEvent.addLocalMonitorForEvents(matching: [.leftMouseDown, .keyDown]) { event -> NSEvent? in
      _ = event.keyCode
      return event
    }
    _ = NSEvent.addLocalMonitorForEvents(matching: [.leftMouseDown, .keyDown]) { event in
      let t = event.type
      if t == .leftMouseDown { _ = event.keyCode }
      switch t {
      case .keyDown: break
      default: _ = event.keyCode
      }
      return event
    }
  }
}
`,
  );
  assert.deepEqual(hits(result), [
    "5:nsevent-property-mismatch",
    "9:nsevent-property-mismatch",
    "13:nsevent-property-mismatch",
    "17:nsevent-property-mismatch",
    "21:nsevent-property-mismatch",
    "25:nsevent-property-mismatch",
    "28:nsevent-property-mismatch",
    "29:nsevent-property-mismatch",
    "30:nsevent-property-mismatch",
    "33:nsevent-property-mismatch",
    "39:nsevent-property-mismatch",
    "43:nsevent-property-mismatch",
    "48:nsevent-property-mismatch",
    "51:nsevent-property-mismatch",
  ]);
  assert.ok(result.findings.every((f) => f.confidence === "fix" && /NSInternalInconsistencyException/.test(f.problem)));
});

test("nsevent-property-mismatch allows single-category masks, type guards and variable masks", (t) => {
  const result = run(
    t,
    `import AppKit
final class C {
  func install(_ mask: NSEvent.EventTypeMask) {
    _ = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { event in
      _ = event.keyCode
      return event
    }
    _ = NSEvent.addLocalMonitorForEvents(matching: [.keyDown, .keyUp]) { event in
      _ = event.characters
      _ = event.isARepeat
      return event
    }
    _ = NSEvent.addLocalMonitorForEvents(matching: [.leftMouseDown, .rightMouseDown]) { event in
      _ = event.clickCount
      _ = event.buttonNumber
      return event
    }
    _ = NSEvent.addLocalMonitorForEvents(matching: [.keyDown, .flagsChanged]) { event in
      _ = event.keyCode
      return event
    }
    _ = NSEvent.addLocalMonitorForEvents(matching: [.leftMouseDown, .rightMouseDown, .keyDown]) { event in
      let isKeyDown = event.type == .keyDown
      let isEscape = isKeyDown && event.keyCode == 53
      if event.type == .keyDown { _ = event.keyCode }
      let ternary = event.type == .keyDown ? event.keyCode : 0
      _ = (isEscape, ternary)
      return event
    }
    _ = NSEvent.addLocalMonitorForEvents(matching: [.leftMouseDown, .keyDown]) { event in
      guard event.type == .keyDown else { return event }
      _ = event.keyCode
      return event
    }
    _ = NSEvent.addLocalMonitorForEvents(matching: [.leftMouseDown, .keyDown, .keyUp]) { event in
      switch event.type {
      case .keyDown, .keyUp:
        _ = event.characters
      default:
        break
      }
      return event
    }
    _ = NSEvent.addLocalMonitorForEvents(matching: [.leftMouseDown, .keyDown]) {
      return $0.type == .keyDown && $0.keyCode == 53 ? nil : $0
    }
    _ = NSEvent.addLocalMonitorForEvents(matching: [.leftMouseDown, .keyDown]) { event -> NSEvent? in
      return event.type == .keyDown && event.keyCode == 53 ? nil : event
    }
    _ = NSEvent.addLocalMonitorForEvents(matching: [.leftMouseDown, .keyDown]) { event in
      let t = event.type
      if t == .keyDown { _ = event.keyCode }
      switch t {
      case .keyDown:
        _ = event.keyCode
      default:
        break
      }
      return event
    }
    _ = NSEvent.addLocalMonitorForEvents(matching: mask) { event in
      _ = event.keyCode
      return event
    }
  }
}
`,
  );
  assert.deepEqual(hits(result), []);
});

test("CLI --rule filters findings and rejects unknown rule names", (t) => {
  const root = fixture(t, {
    "Package.swift": PACKAGE_MACOS_14,
    "Sources/App/V.swift": [
      "import AppKit",
      "import SwiftUI",
      'struct V: View { var body: some View { Text("a").cornerRadius(4) } }',
      "func bad() { _ = NSEvent.addLocalMonitorForEvents(matching: [.leftMouseDown, .keyDown]) { $0.keyCode == 53 ? nil : $0 } }",
    ].join("\n"),
  });
  const cli = (...args) => spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8" });

  const onlyEvent = cli(root, "--rule", "nsevent-property-mismatch", "--json");
  assert.equal(onlyEvent.status, 1);
  assert.deepEqual(JSON.parse(onlyEvent.stdout).findings.map((f) => f.rule), ["nsevent-property-mismatch"]);

  const cleanOther = cli(root, "--rule=foreground-color");
  assert.equal(cleanOther.status, 0);

  assert.equal(cli(root, "--rule", "no-such-rule").status, 2);
});
