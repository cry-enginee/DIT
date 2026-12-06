// C# 5.0 / .NET Framework WinRT bridge. Build with dotNet.uwpCompiler.
using System;
using System.Collections.Generic;
using System.Reflection;
using Windows.Data.Text;

[assembly: AssemblyTitle("aardio string.wordsSegmenter")]
[assembly: AssemblyDescription("Windows.Data.Text.WordsSegmenter bridge for aardio")]
[assembly: AssemblyVersion("1.1.0.0")]
[assembly: AssemblyFileVersion("1.1.0.0")]

namespace aardio.WordsSegmentation
{
    public sealed class Segmenter
    {
        private readonly WordsSegmenter engine;

        public Segmenter(string language)
        {
            engine = new WordsSegmenter(language);
        }

        public string ResolvedLanguage
        {
            get { return engine.ResolvedLanguage; }
        }

        public string[] GetWords(string text)
        {
            var words = engine.GetTokens(text);
            var result = new string[words.Count];
            for (int i = 0; i < words.Count; i++)
                result[i] = words[i].Text ?? "";
            return result;
        }

        // Token details cross the bridge as object[] { string[] texts, int[] numbers }:
        //   texts   per token: text, then per alternate form: alternateText, normalizationFormat
        //   numbers per token: start, length, formCount, then per alternate form: start, length
        // Positions and lengths are zero-based UTF-16 code units, not UTF-8 bytes.
        // aardio converts typed one-dimensional arrays in a single step. Do not return one
        // object[] per token: aardio receives nested object arrays as .NET proxies and pays
        // one bridge call per element (measured about 3 ms per word; 500 words took 859 ms).
        public object[] GetTokenData(string text)
        {
            var words = engine.GetTokens(text);
            var texts = new List<string>(words.Count);
            var numbers = new List<int>(words.Count * 3);
            for (int i = 0; i < words.Count; i++)
                AppendToken(words[i], texts, numbers);
            return new object[] { texts.ToArray(), numbers.ToArray() };
        }

        // Same layout with zero or one token. Preserves native GetTokenAt:
        // the token containing startIndex, or the first token after it.
        public object[] GetTokenAtData(string text, int startIndex)
        {
            if (startIndex < 0 || startIndex >= text.Length)
                throw new ArgumentOutOfRangeException("startIndex", "Index must be within the UTF-16 text length.");
            var texts = new List<string>();
            var numbers = new List<int>();
            var word = engine.GetTokenAt(text, (uint)startIndex);
            if (word != null) AppendToken(word, texts, numbers);
            return new object[] { texts.ToArray(), numbers.ToArray() };
        }

        private static void AppendToken(WordSegment word, List<string> texts, List<int> numbers)
        {
            var source = word.SourceTextSegment;
            var forms = word.AlternateForms;
            texts.Add(word.Text ?? "");
            numbers.Add((int)source.StartPosition);
            numbers.Add((int)source.Length);
            numbers.Add(forms.Count);
            for (int i = 0; i < forms.Count; i++)
            {
                var form = forms[i];
                var span = form.SourceTextSegment;
                texts.Add(form.AlternateText ?? "");
                texts.Add(form.NormalizationFormat.ToString());
                numbers.Add((int)span.StartPosition);
                numbers.Add((int)span.Length);
            }
        }
    }
}
