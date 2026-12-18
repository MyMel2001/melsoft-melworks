// MelCromedia MCP Server - stdio JSON-RPC bridge for Flash vector authoring & AS3 compiler operations
const As3Engine = require('./src/as3');

function listTools() {
  return [
    {
      name: 'melcromedia_check_as3_syntax',
      description: 'Check ActionScript 3.0 source code for syntax errors and warnings.',
      inputSchema: {
        type: 'object',
        properties: {
          code: { type: 'string', description: 'ActionScript 3.0 source text.' }
        },
        required: ['code']
      }
    },
    {
      name: 'melcromedia_compile_as3',
      description: 'Compile ActionScript 3.0 source text into an AVM2 ABC bytecode block.',
      inputSchema: {
        type: 'object',
        properties: {
          code: { type: 'string', description: 'ActionScript 3.0 source text.' },
          blockName: { type: 'string', description: 'Name of the compiled block, e.g. "frame_1".' }
        },
        required: ['code']
      }
    }
  ];
}

async function callTool(name, args) {
  if (name === 'melcromedia_check_as3_syntax') {
    const code = (args && args.code) || '';
    const res = new As3Engine.As3Runtime().checkSyntax(code);
    return { content: [{ type: 'text', text: JSON.stringify({ tool: name, result: res }) }], isError: false };
  }

  if (name === 'melcromedia_compile_as3') {
    const code = (args && args.code) || '';
    const blockName = (args && args.blockName) || 'frame_actions';
    let abc;
    let dis;
    try {
      abc = As3Engine.As3Compiler.compile(code, { className: 'Main' });
      dis = As3Engine.As3Disassembler.disassemble(abc);
    } catch (err) {
      return { content: [{ type: 'text', text: JSON.stringify({ tool: name, error: err.message }) }], isError: true };
    }
    const compiled = {
      name: blockName,
      byteLength: abc.length,
      disassembly: { instructions: dis.methods.reduce((all, m) => all.concat([`; method ${m.methodName}`], m.instructions), []) }
    };
    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          tool: name,
          result: {
            name: compiled.name,
            byteLength: compiled.byteLength,
            disassembly: compiled.disassembly.instructions
          }
        })
      }],
      isError: false
    };
  }

  return { content: [{ type: 'text', text: JSON.stringify({ error: `Unknown tool: ${name}` }) }], isError: true };
}

async function handleRequest(message) {
  if (!message || typeof message !== 'object' || Array.isArray(message)) {
    return { jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid Request' } };
  }
  const method = message.method;
  if (method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id: message.id,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'melcromedia', version: '1.0.0' }
      }
    };
  }
  if (typeof method === 'string' && method.startsWith('notifications/')) return null;
  if (method === 'ping') return { jsonrpc: '2.0', id: message.id, result: {} };
  if (method === 'tools/list') return { jsonrpc: '2.0', id: message.id, result: { tools: listTools() } };
  if (method === 'tools/call') {
    const tool = (message.params && message.params.name) || '';
    const args = (message.params && message.params.arguments) || {};
    let callResult;
    try {
      callResult = await callTool(tool, args);
    } catch (err) {
      callResult = {
        content: [{ type: 'text', text: JSON.stringify({ tool, error: (err && err.message) ? err.message : String(err) }) }],
        isError: true
      };
    }
    return { jsonrpc: '2.0', id: message.id, result: callResult };
  }
  if (message.id === undefined) return null; // unknown notification: never reply
  return { jsonrpc: '2.0', id: message.id, error: { code: -32601, message: `Method not found: ${method}` } };
}

module.exports = { listTools, callTool, handleRequest };

if (require.main === module) {
  const readline = require('readline');
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: false });
  rl.on('line', async (line) => {
    if (!line.trim()) return;
    let req;
    try {
      req = JSON.parse(line);
    } catch (err) {
      console.log(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }));
      return;
    }
    try {
      const res = await handleRequest(req);
      if (res) console.log(JSON.stringify(res));
    } catch (err) {
      const id = (req && req.id !== undefined) ? req.id : null;
      console.log(JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32603, message: 'Internal error: ' + ((err && err.message) || err) } }));
    }
  });
}
