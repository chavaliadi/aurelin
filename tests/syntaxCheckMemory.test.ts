import { describe, it, expect, vi, beforeEach } from 'vitest';

const {
  initMock,
  loadLanguageMock,
  setLanguageMock,
  parseMock,
  parserDeleteMock,
  treeDeleteMock,
  hasErrorMock,
  callOrder,
  mockLanguage,
} = vi.hoisted(() => {
  const order: string[] = [];
  const treeDelete = vi.fn(() => order.push('tree.delete'));
  const parserDelete = vi.fn(() => order.push('parser.delete'));
  const hasError = vi.fn(() => false);
  const parse = vi.fn(() => ({
    rootNode: {
      hasError,
      type: 'module',
      text: '',
      startPosition: { row: 0, column: 0 },
      isMissing: () => false,
      childCount: 0,
      child: () => null,
    },
    delete: treeDelete,
  }));
  const setLanguage = vi.fn();
  const lang = { delete: vi.fn() };
  const loadLang = vi.fn(async () => lang);
  const init = vi.fn(async () => undefined);

  return {
    initMock: init,
    loadLanguageMock: loadLang,
    setLanguageMock: setLanguage,
    parseMock: parse,
    parserDeleteMock: parserDelete,
    treeDeleteMock: treeDelete,
    hasErrorMock: hasError,
    callOrder: order,
    mockLanguage: lang,
  };
});

vi.mock('web-tree-sitter', () => {
  class MockParser {
    static init = initMock;
    static Language = {
      load: loadLanguageMock,
    };
    setLanguage = setLanguageMock;
    parse = parseMock;
    delete = parserDeleteMock;
  }

  return { default: MockParser };
});

import { checkSyntaxByLanguage } from '@/lib/analyzer/syntaxCheck';

describe('syntaxCheck WASM allocation cleanup (PR B)', () => {
  beforeEach(() => {
    setLanguageMock.mockClear();
    parseMock.mockClear();
    parserDeleteMock.mockClear();
    treeDeleteMock.mockClear();
    hasErrorMock.mockReset();
    hasErrorMock.mockReturnValue(false);
    mockLanguage.delete.mockClear();
    callOrder.length = 0;
  });

  it('deletes tree then parser on a clean parse without deleting cached language', async () => {
    const res = await checkSyntaxByLanguage('def ok():\n    return 1\n', 'py');

    expect(res).toEqual({ status: 'pass', syntaxErrors: [] });
    expect(treeDeleteMock).toHaveBeenCalledTimes(1);
    expect(parserDeleteMock).toHaveBeenCalledTimes(1);
    expect(callOrder).toEqual(['tree.delete', 'parser.delete']);
    expect(mockLanguage.delete).not.toHaveBeenCalled();
  });

  it('deletes tree then parser when syntax errors are found', async () => {
    hasErrorMock.mockReturnValue(true);

    const res = await checkSyntaxByLanguage('def bad(:\n', 'py');

    expect(res.status).toBe('fail');
    expect(treeDeleteMock).toHaveBeenCalledTimes(1);
    expect(parserDeleteMock).toHaveBeenCalledTimes(1);
    expect(callOrder).toEqual(['tree.delete', 'parser.delete']);
    expect(mockLanguage.delete).not.toHaveBeenCalled();
  });

  it('deletes parser even when parse() throws, and returns unknown status', async () => {
    parseMock.mockImplementationOnce(() => {
      throw new Error('WASM parse crash');
    });

    const res = await checkSyntaxByLanguage('def crash(): pass', 'py');

    expect(res).toEqual({ status: 'unknown', syntaxErrors: [] });
    expect(treeDeleteMock).not.toHaveBeenCalled();
    expect(parserDeleteMock).toHaveBeenCalledTimes(1);
    expect(mockLanguage.delete).not.toHaveBeenCalled();
  });

  it('deletes tree then parser even when tree inspection throws', async () => {
    hasErrorMock.mockImplementationOnce(() => {
      throw new Error('rootNode inspection crash');
    });

    const res = await checkSyntaxByLanguage('def boom(): pass', 'py');

    expect(res).toEqual({ status: 'unknown', syntaxErrors: [] });
    expect(treeDeleteMock).toHaveBeenCalledTimes(1);
    expect(parserDeleteMock).toHaveBeenCalledTimes(1);
    expect(callOrder).toEqual(['tree.delete', 'parser.delete']);
    expect(mockLanguage.delete).not.toHaveBeenCalled();
  });

  it('reuses cached Language across multiple parses without reloading', async () => {
    const loadsBefore = loadLanguageMock.mock.calls.length;
    await checkSyntaxByLanguage('def one(): pass', 'py');
    await checkSyntaxByLanguage('def two(): pass', 'py');

    expect(loadLanguageMock.mock.calls.length).toBe(loadsBefore);
    expect(mockLanguage.delete).not.toHaveBeenCalled();
  });
});
