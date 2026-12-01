import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeHtml } from './sanitize.js';

describe('sanitizeHtml', () => {
  it('allows safe formatting tags (StarterKit + underline)', () => {
    const input = '<p>Hello <strong>bold</strong>, <em>italic</em>, and <u>underline</u></p>';
    assert.equal(sanitizeHtml(input), input);
  });

  it('strips <script> tags and their inner payload entirely', () => {
    const input = '<p>Normal text</p><script>alert(1)</script>';
    assert.equal(sanitizeHtml(input), '<p>Normal text</p>');
  });

  it('strips nested obfuscated script tags', () => {
    assert.equal(sanitizeHtml('<p>Safe</p><scr<script>alert(1)</script>ipt>evil()</script>'), '<p>Safe</p>');
    assert.equal(sanitizeHtml('<p>Safe</p><scr<script>ipt>alert(1)</scr</script>ipt>'), '<p>Safe</p>');
  });

  it('strips dangerous event handler attributes', () => {
    const input = '<p onclick="stealToken()">Click me</p>';
    assert.equal(sanitizeHtml(input), '<p>Click me</p>');
  });

  it('strips javascript: and entity-encoded javascript: URIs from links', () => {
    assert.equal(sanitizeHtml('<a href="javascript:alert(1)">Click</a>'), '<a>Click</a>');
    assert.equal(sanitizeHtml('<a href="&#106;avascript:alert(1)">Click</a>'), '<a>Click</a>');
    assert.equal(sanitizeHtml('<a href="java\tscript:alert(1)">Click</a>'), '<a>Click</a>');
  });

  it('strips dangerous src URIs and non-checkbox inputs', () => {
    assert.equal(sanitizeHtml('<img src="javascript:alert(1)" alt="x">'), '<img alt="x">');
    assert.equal(sanitizeHtml('<input type="text" value="phish">'), '');
  });

  it('allows http: and https: links and adds noopener noreferrer for _blank', () => {
    const input = '<a href="https://example.com" target="_blank">Link</a>';
    assert.equal(
      sanitizeHtml(input),
      '<a href="https://example.com" target="_blank" rel="noopener noreferrer">Link</a>'
    );
  });

  it('preserves Tiptap TaskList and TaskItem markup', () => {
    const input =
      '<ul data-type="taskList"><li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked="checked"><span></span></label><div><p>Done</p></div></li></ul>';
    assert.equal(sanitizeHtml(input), input);
  });

  it('filters unsafe CSS styles while keeping safe color rules', () => {
    const input = '<span style="color: #2563eb; background-image: url(javascript:alert(1))">Hi</span>';
    assert.equal(sanitizeHtml(input), '<span style="color: #2563eb">Hi</span>');
  });

  it('escapes double quotes in attributes to prevent injection', () => {
    const input = '<a href="https://example.com/?q=&quot;onclick=&quot;alert(1)">Link</a>';
    assert.equal(
      sanitizeHtml(input),
      '<a href="https://example.com/?q=&quot;onclick=&quot;alert(1)">Link</a>'
    );
  });

  it('strips unknown tags and dangerous containers like iframe/svg', () => {
    const input = '<p>Allowed</p><iframe src="https://evil.com">bad</iframe><svg onload="alert(1)"><circle/></svg>';
    assert.equal(sanitizeHtml(input), '<p>Allowed</p>');
  });

  it('handles self-closing tags and class attributes', () => {
    const input = '<p class="my-class">Line 1<br />Line 2</p>';
    assert.equal(sanitizeHtml(input), input);
  });

  it('strips slash-delimited attributes, event handlers, and unclosed trailing tags', () => {
    assert.equal(sanitizeHtml('<img/onerror=alert(1)>'), '<img>');
    assert.equal(sanitizeHtml('<img/src="https://example.com/a.png"/onerror=alert(1)>'), '<img src="https://example.com/a.png">');
    assert.equal(sanitizeHtml('<a/href="javascript:alert(1)">Link</a>'), '<a>Link</a>');
    assert.equal(sanitizeHtml('<p>Safe</p><img src=x onerror=alert(1)'), '<p>Safe</p>');
  });
});
