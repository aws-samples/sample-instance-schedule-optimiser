import express from 'express'
import axios from 'axios'
import cors from 'cors'
import * as ssm from '@aws-sdk/client-ssm';

const region = process.env['AWS_REGION'];
const client = new ssm.SSMClient({ region });

let backendUri = undefined;

const app = express()
app.use(cors())
const port = 3001;

app.get('/', async (req, res) => {
  try {
    const backendUri = await getBackendUri();
    const response = await axios({
      url: backendUri,
      method: 'get',
      timeout: 10000
    });

    // send a response
    res.send({
      "backend": response.data,
    });

  } catch (e) {
    console.error(e)
    res.send({
      "message": "hello, error getting data"
    })
  }

})

app.listen(port, () => {
  console.log(`App listening on port ${port}`)
})

async function getBackendUri() {
  if (!backendUri) {
    const command = new ssm.GetParameterCommand({
      Name: "backendURI",
    });
    const response = await client.send(command);

    backendUri = response.Parameter.Value;
    if (!backendUri) {
      throw new Error('Unable to get backend URI');
    }
  }
  return backendUri;
}
