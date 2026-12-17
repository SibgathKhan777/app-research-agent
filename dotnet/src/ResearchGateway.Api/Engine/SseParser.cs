using System.Text;

namespace ResearchGateway.Api.Engine;

public sealed record SseFrame(string Event, string Data, string? Id);

/// <summary>Line-by-line Server-Sent Events parser (WHATWG rules for event, data, id; comments and retry ignored).</summary>
public sealed class SseParser
{
    private string? _event;
    private string? _id;
    private readonly StringBuilder _data = new();
    private bool _hasData;

    /// <summary>Feed one line without its terminator. Returns a frame when a blank line completes one.</summary>
    public SseFrame? Feed(string line)
    {
        if (line.Length == 0)
        {
            if (!_hasData)
            {
                _event = null;
                return null;
            }
            var frame = new SseFrame(_event ?? "message", _data.ToString(), _id);
            _event = null;
            _data.Clear();
            _hasData = false;
            return frame;
        }
        if (line[0] == ':')
            return null;

        var colon = line.IndexOf(':');
        var field = colon < 0 ? line : line[..colon];
        var value = colon < 0 ? "" : line[(colon + 1)..];
        if (value.StartsWith(' '))
            value = value[1..];

        switch (field)
        {
            case "event":
                _event = value;
                break;
            case "data":
                if (_hasData)
                    _data.Append('\n');
                _data.Append(value);
                _hasData = true;
                break;
            case "id":
                _id = value;
                break;
        }
        return null;
    }
}
