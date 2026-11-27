let http = require('http');

let server = http.createServer(function (req, res) {
    res.writeHead(200, {'Content-Type': 'application/json'});
    res.end(JSON.stringify({message: "Hello from the server!"}));
});

server.listen(3000);
console.log('Server is running at http://localhost:3000');