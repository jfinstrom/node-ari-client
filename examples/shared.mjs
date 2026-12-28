// Connection settings and error handling used by every example.
//
// ARI_URL       default http://localhost:8088
// ARI_USER      ARI username from ari.conf
// ARI_PASSWORD  ARI password from ari.conf

import client from '@jfinstrom/ari-client';

const {
	ARI_URL = 'http://localhost:8088',
	ARI_USER,
	ARI_PASSWORD
} = process.env;

export const connect = () => client.connect(ARI_URL, ARI_USER, ARI_PASSWORD);

// an error thrown from an async event listener would end the process
export const safe = (listener) => async (...args) => {
	try {
		await listener(...args);
	} catch (err) {
		console.error(err.message);
	}
};
