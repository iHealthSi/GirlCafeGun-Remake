// Poses of the 2017 client's Live2D (Cubism 2) characters: the game's own runtime (Live2DUnity.dll) evaluates a
// model at given parameter values, and every draw call it makes is written out as a mesh.
//
// Usage: L2dDump <job.json>
// job.json: {"models": [{"moc": "<.moc file>", "base": "<out .json>",
//            "poses": [{"out": "<out .json>", "ops": [["set"|"add"|"mult", "<PARAM_ID>", value], ...]}]}]}
// base: canvas size and, per drawable, texture, blend, uvs and triangles (the same in every pose).
// pose: the drawables in draw order with their opacity and vertex positions (canvas pixels, y down).
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Reflection;
using System.Text;
using System.Text.Json;
using live2d;

sealed class Draw
{
    public int Id, Tex, Blend;
    public float Opacity;
    public float[] Points;
}

sealed class Capture : DrawParam
{
    public readonly List<Draw> Draws = new List<Draw>();
    public readonly Dictionary<ushort[], int> Ids = new Dictionary<ushort[], int>(ReferenceEqualityComparer.Instance);
    public readonly List<(ushort[] idx, float[] uv, int tex, int blend)> Meshes = new List<(ushort[], float[], int, int)>();

    public override void drawTexture(int textureNo, int vertexCount, ushort[] indexArray, float[] vertexArray, float[] uvArray,
                                     float opacity, int colorCompositionType)
    {
        if (indexArray == null || vertexArray == null || opacity <= 0.001f)
            return;
        if (!Ids.TryGetValue(indexArray, out int id))
        {
            id = Meshes.Count;
            Ids[indexArray] = id;
            Meshes.Add(((ushort[])indexArray.Clone(), (float[])uvArray.Clone(), textureNo, colorCompositionType));
        }
        Draws.Add(new Draw { Id = id, Tex = textureNo, Blend = colorCompositionType, Opacity = opacity,
                             Points = (float[])vertexArray.Clone() });
    }

    public override void drawLast() { }
}

sealed class DumpModel : ALive2DModel
{
    public Capture Dp = new Capture();
    public override DrawParam getDrawParam() => Dp;
    public override void draw() => getModelContext().draw(Dp);
}

static class Program
{
    static string F(float v, string fmt) => v.ToString(fmt, CultureInfo.InvariantCulture);

    static int Main(string[] args)
    {
        if (args.Length != 1)
        {
            Console.Error.WriteLine("usage: L2dDump <job.json>");
            return 2;
        }
        // BufferPre clipping hands every draw to the runtime's Unity renderer: Ignore keeps the draws plain
        typeof(DrawParam).GetField("CLIP_METHOD", BindingFlags.NonPublic | BindingFlags.Static)
                         .SetValue(null, DrawParam.ClippingMethod.Ignore);
        using var job = JsonDocument.Parse(File.ReadAllText(args[0]));
        int failed = 0;
        foreach (var m in job.RootElement.GetProperty("models").EnumerateArray())
        {
            string moc = m.GetProperty("moc").GetString();
            try
            {
                failed += DumpOne(moc, m);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine("FAIL " + moc + ": " + ex);
                failed++;
            }
        }
        return failed == 0 ? 0 : 1;
    }

    static int DumpOne(string moc, JsonElement m)
    {
        var model = new DumpModel();
        using (var s = new MemoryStream(File.ReadAllBytes(moc)))
            ALive2DModel.loadModel_exe(model, s);
        if (model.getModelImpl() == null)
            throw new Exception("the runtime did not load the model");
        model.update();
        model.saveParam();                                   // the model's own default values
        int poses = 0;
        foreach (var p in m.GetProperty("poses").EnumerateArray())
        {
            model.loadParam();
            foreach (var op in p.GetProperty("ops").EnumerateArray())
            {
                string kind = op[0].GetString(), id = op[1].GetString();
                float v = op[2].GetSingle();
                if (kind == "set") model.setParamFloat(id, v, 1f);
                else if (kind == "add") model.addToParamFloat(id, v, 1f);
                else if (kind == "mult") model.multParamFloat(id, v, 1f);
            }
            model.Dp.Draws.Clear();
            model.update();
            model.draw();
            var sb = new StringBuilder("{\"draws\":[");
            for (int i = 0; i < model.Dp.Draws.Count; i++)
            {
                var d = model.Dp.Draws[i];
                if (i > 0) sb.Append(',');
                sb.Append("[").Append(d.Id).Append(',').Append(F(d.Opacity, "0.###")).Append(",[");
                for (int j = 0; j < d.Points.Length; j++)
                {
                    if (j > 0) sb.Append(',');
                    sb.Append(F(d.Points[j], "0.#"));
                }
                sb.Append("]]");
            }
            sb.Append("]}");
            Write(p.GetProperty("out").GetString(), sb.ToString());
            poses++;
        }
        var b = new StringBuilder("{\"canvas\":[");
        b.Append(F(model.getCanvasWidth(), "0.###")).Append(',').Append(F(model.getCanvasHeight(), "0.###")).Append("],\"meshes\":[");
        for (int i = 0; i < model.Dp.Meshes.Count; i++)
        {
            var (idx, uv, tex, blend) = model.Dp.Meshes[i];
            if (i > 0) b.Append(',');
            b.Append("{\"tex\":").Append(tex).Append(",\"blend\":").Append(blend).Append(",\"uv\":[");
            for (int j = 0; j < uv.Length; j++)
            {
                if (j > 0) b.Append(',');
                b.Append(F(uv[j], "0.#####"));
            }
            b.Append("],\"idx\":[");
            for (int j = 0; j < idx.Length; j++)
            {
                if (j > 0) b.Append(',');
                b.Append(idx[j]);
            }
            b.Append("]}");
        }
        b.Append("]}");
        Write(m.GetProperty("base").GetString(), b.ToString());
        Console.WriteLine("ok " + moc + ": " + poses + " poses, " + model.Dp.Meshes.Count + " meshes");
        return 0;
    }

    static void Write(string path, string text)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(path)));
        File.WriteAllText(path + ".tmp", text);
        File.Move(path + ".tmp", path, true);
    }
}
