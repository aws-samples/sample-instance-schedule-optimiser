import express from 'express'
import axios from 'axios'
import * as ssm from '@aws-sdk/client-ssm';
import { ExecuteStatementCommand, RDSDataClient } from '@aws-sdk/client-rds-data';

const region = process.env['AWS_REGION'];
const client = new ssm.SSMClient({ region });
const rdsClient = new RDSDataClient({ region });

let authDNS = undefined;
let databaseArn = undefined;
let secretArn = undefined;

const app = express()
const port = 3000;

app.get('/', async (req, res) => {
  try {
    // get application token from authorization server (fake)
    const authDNS = await getAuthServerDNS();
    const dbArn = await getDatabaseArn();
    const dbSecretArn = await getDatabaseSecretArn();
    const response = await axios({
      url: authDNS,
      method: 'get',
      timeout: 10000
    });

    // initialize the db if empty
    await rdsClient.send(new ExecuteStatementCommand({
      resourceArn: dbArn,
      secretArn: dbSecretArn,
      database: 'sample',
      sql: 'CREATE TABLE IF NOT EXISTS users(id VARCHAR(255), firstName VARCHAR(255), lastName VARCHAR(255));',
    }));

    // make a connection to the rds database
    const results = await rdsClient.send(new ExecuteStatementCommand({
      resourceArn: dbArn,
      secretArn: dbSecretArn,
      database: 'sample',
      sql: 'SELECT * FROM users',
    }));

    // send a response
    res.send({
      "authServer": response.data,
      "database": results.records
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

async function getAuthServerDNS() {
  if (!authDNS) {
    const command = new ssm.GetParameterCommand({
      Name: "authserverURI",
    });
    const response = await client.send(command);

    authDNS = response.Parameter.Value;
    if (!authDNS) {
      throw new Error('Unable to get Auth DNS');
    }
  }
  return authDNS;
}

async function getDatabaseArn() {
  if (!databaseArn) {
    const command = new ssm.GetParameterCommand({
      Name: "webAppDatabaseArn",
    });
    const response = await client.send(command);

    databaseArn = response.Parameter.Value;
    if (!databaseArn) {
      throw new Error('Unable to get database arn');
    }
  }
  return databaseArn;
}

async function getDatabaseSecretArn() {
  if (!secretArn) {
    const command = new ssm.GetParameterCommand({
      Name: "webAppDatabaseSecretArn",
    });
    const response = await client.send(command);

    secretArn = response.Parameter.Value;
    if (!secretArn) {
      throw new Error('Unable to get database secret arn');
    }
  }
  return secretArn;
}