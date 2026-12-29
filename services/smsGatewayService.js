const http = require("http");
const https = require("https");

async function sendSMS(phone, message) {
  const gatewayUrl = process.env.SMS_GATEWAY_URL;
  const username = process.env.SMS_GATEWAY_USERNAME;
  const password = process.env.SMS_GATEWAY_PASSWORD;

  if (!gatewayUrl || !username || !password) {
    throw new Error(
      "SMS Gateway environment variables are missing."
    );
  }

  let url;

  try {
    url = new URL(gatewayUrl);
  } catch {
    throw new Error("Invalid SMS Gateway URL.");
  }

  if (!["http:", "https:"].includes(url.protocol)) {
    throw new Error("Invalid SMS Gateway URL protocol.");
  }

  // Existing Android SMS Gateway endpoint
  url.pathname = "/3rdparty/v1/messages";
  url.search = "";

  const auth = Buffer.from(
    `${username}:${password}`
  ).toString("base64");

  const payload = JSON.stringify({
    textMessage: {
      text: message,
    },
    phoneNumbers: [phone],
  });

  const transport =
    url.protocol === "https:" ? https : http;

  console.log("====================================");
  console.log("ANDROID SMS GATEWAY REQUEST");
  console.log("Gateway Host:", url.host);
  console.log("Endpoint:", url.pathname);
  console.log("Phone:", phone);
  console.log("====================================");

  return new Promise((resolve, reject) => {
    let settled = false;

    const finish = (callback, value) => {
      if (settled) return;
      settled = true;
      callback(value);
    };

    const request = transport.request(
      url,
      {
        method: "POST",
        timeout: 30000,
        headers: {
          Authorization: `Basic ${auth}`,
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(payload),
          Accept: "application/json",
        },
      },
      (response) => {
        let responseData = "";

        response.on("data", (chunk) => {
          responseData += chunk;
        });

        response.on("end", () => {
          console.log("SMS GATEWAY RESPONSE");
          console.log("HTTP Status:", response.statusCode);
          console.log("Response:", responseData);

          if (
            response.statusCode < 200 ||
            response.statusCode >= 300
          ) {
            return finish(
              reject,
              new Error(
                `SMS Gateway returned HTTP ${response.statusCode}: ${responseData}`
              )
            );
          }

          let result = {};

          try {
            result = responseData
              ? JSON.parse(responseData)
              : {};
          } catch {
            result = {
              response: responseData,
            };
          }

          finish(resolve, result);
        });

        response.on("error", (error) => {
          finish(reject, error);
        });
      }
    );

    request.on("timeout", () => {
      request.destroy(
        new Error(
          "SMS Gateway did not respond within 30 seconds. SMS delivery may already have occurred; do not automatically retry."
        )
      );
    });

    request.on("error", (error) => {
      finish(reject, error);
    });

    request.write(payload);
    request.end();
  });
}

module.exports = {
  sendSMS,
};
