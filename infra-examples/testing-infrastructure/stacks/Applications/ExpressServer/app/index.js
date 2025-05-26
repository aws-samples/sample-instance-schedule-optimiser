import express from 'express'
import * as ssm from '@aws-sdk/client-ssm';
import axios from 'axios';

const app = express()
const port = 3000
const region = process.env['AWS_REGION'];
const client = new ssm.SSMClient({ region });

const input = {
  Name: "authserverURI",
};

let authDNS = undefined;

app.get('/', (req, res) => {
  res.send({
    "message": "hello"
  })
});

app.get('/with-auth', async (req, res) => {
  try {
    const authDNS = await getAuthServerDNS();
    const response = await axios({
      url: authDNS,
      method: 'get',
      timeout: 10000
    });

    res.send({
      "message": "hello with auth",
      authServer: response.data
    });
  } catch (e) {
    console.error(e)
    res.send({
      "message": "hello, error getting auth"
    })
  }
});

app.listen(port, () => {
  console.log(`App listening on port ${port}`)
})

async function getAuthServerDNS() {
  if (!authDNS) {
    const command = new ssm.GetParameterCommand(input);
    const response = await client.send(command);
    console.log(JSON.stringify(response, null, 2));
    authDNS = response.Parameter.Value;
    if (!authDNS) {
      throw new Error('Unable to get Auth DNS');
    }
  }
  return authDNS;
}