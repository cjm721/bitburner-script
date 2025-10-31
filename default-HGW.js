/** @param {NS} ns */
function getMoneyServers(ns) {
  let infiniteLoopProtection = 9999; // In case you mess with this code, this should save you from getting stuck

  let serversToScan = ["home"]; // Servers we know about, but have no yet scanned
  let discoveredServers = [];  // Servers we have scanned
  let hackableServers = [];   // Servers we can hack


  while (serversToScan.length > 0 && infiniteLoopProtection-- > 0) {  // Loop until the list of servers to scan is empty
    let serverName = serversToScan.pop(); // Get the next server to be scanned

    // Scan all servers that are connected current server)
    for (let connectedServer of ns.scan(serverName)) {
      // If we haven't already scanned this servers, add it to the queue of servers to be scanned  
      if (!discoveredServers.includes(connectedServer)) serversToScan.push(connectedServer); //  
    }

    // Mark this server as scanned
    discoveredServers.push(serverName);

    if (ns.hasRootAccess(serverName) && ns.getServerMaxMoney(serverName) > 0) {
      hackableServers.push(serverName);
    }
  }

  hackableServers.sort((a, b) => ns.getServerMaxMoney(b) - ns.getServerMaxMoney(a))
  // ns.print(JSON.stringify(hackableServers));
  return hackableServers
}

/** @param {NS} ns */
function getComputeServers(ns) {
  let infiniteLoopProtection = 9999; // In case you mess with this code, this should save you from getting stuck

  let serversToScan = ["home"]; // Servers we know about, but have no yet scanned
  let discoveredServers = [];  // Servers we have scanned
  let hackableServers = [];   // Servers we can hack


  while (serversToScan.length > 0 && infiniteLoopProtection-- > 0) {  // Loop until the list of servers to scan is empty
    let serverName = serversToScan.pop(); // Get the next server to be scanned

    // Scan all servers that are connected current server)
    for (let connectedServer of ns.scan(serverName)) {
      // If we haven't already scanned this servers, add it to the queue of servers to be scanned  
      if (!discoveredServers.includes(connectedServer)) serversToScan.push(connectedServer); //  
    }

    // Mark this server as scanned
    discoveredServers.push(serverName);

    if (ns.hasRootAccess(serverName) && ns.getServerMaxRam(serverName) > 0) {
      // if (serverName == "home") {
      //   continue;
      // }
      hackableServers.push(serverName);
    }
  }

  return hackableServers
}

var weakenRam;
var growRam;
var hackRam;
var shareRam;

/** @param {NS} ns */
export async function main(ns) {
  ns.disableLog("ALL")
  ns.clearLog()

  const securityOffset = 0.1 // ~2 Weaken Calls
  const moneyOffset = 0.01; // 1%
  const hackLimit = 0.50;
  const minCapability = 0.0;


  growRam = ns.getScriptRam("base/grow-once.js");
  weakenRam = ns.getScriptRam("base/weaken-once.js");
  hackRam = ns.getScriptRam("base/hack-once.js");
  shareRam = ns.getScriptRam("base/share-once.js");


  let inProgress = {};
  let xpCyclePid = -1;
  if (ns.fileExists("assit-status.json")) {
    inProgress = JSON.parse(ns.read("assit-status.json"));
  }
  ns.atExit(() => ns.write("assist-status.json", JSON.stringify(inProgress), "w"))

  mainLoop: while (true) {
    const assitingServers = getComputeServers(ns)//.filter(a => a != "home")
    exportNeededScripts(ns, assitingServers)
    const moneyServers = getMoneyServers(ns)
    // ns.printf("Tracking: %s", JSON.stringify(inProgress))
    servers: for (const moneyServer of moneyServers) {
      if (inProgress[moneyServer]) {
        for (let pidCount = 0; pidCount < inProgress[moneyServer].length; pidCount++) {
          let pid = inProgress[moneyServer].shift();
          if (ns.isRunning(pid)) {
            inProgress[moneyServer].push(pid);
            //ns.printf("Processes Still Running Targeting: %s", moneyServer)
            continue servers;
          }
        }
        // ns.print(`Nothing Running Targeting: ${moneyServer}`)
      } else {
        ns.print(`${moneyServer} has no progress information`)
        inProgress[moneyServer] = [];
      }
      // ns.print("Analyzing " + moneyServer)

      let securityRemaining = ns.getServerSecurityLevel(moneyServer) - (ns.getServerMinSecurityLevel(moneyServer) + securityOffset);
      if (securityRemaining > 0) {
        //  ns.printf("Need to Weaken by %f", securityRemaining)
        let inFlight = 0;
        for (let i = 0; i < assitingServers.length; i++) {
          if (securityRemaining <= 0) {
            continue servers;
          }
          {
            let assitingServerName = assitingServers.shift();
            assitingServers.push(assitingServerName)
            var assitingServer = ns.getServer(assitingServerName);
          }

          const threadsAvailable = Math.floor((maxRam(assitingServer) - assitingServer.ramUsed) / weakenRam)
          if (threadsAvailable == 0) {
            continue;
          }
          const perThreadDecrease = ns.weakenAnalyze(1, assitingServer.cpuCores);
          const threadsNeeded = Math.ceil(securityRemaining / perThreadDecrease);

          if (threadsAvailable / threadsNeeded < minCapability) {
            // ns.printf("Not Enough Capacity on %s to Assist, Need %d have %d, Per Thread %f",assitingServer.hostname,threadsNeeded,threadsAvailable, perThreadDecrease);
            continue;
          }

          const threadsUsed = Math.max(1, Math.min(threadsNeeded, threadsAvailable));
          ns.printf("Assisting %s with %d from %s to weaken by %f. Available: %d", moneyServer, threadsUsed, assitingServer.hostname, perThreadDecrease * threadsUsed, threadsAvailable)
          if (threadsUsed > 0) {
            inFlight++;

            let pid = ns.exec("base/weaken-once.js", assitingServer.hostname, threadsUsed, moneyServer)
            inProgress[moneyServer].push(pid)
            securityRemaining -= perThreadDecrease * threadsUsed
          }
        }
        continue servers;
      }

      let moneyPercent = 1 - ns.getServerMoneyAvailable(moneyServer) / ns.getServerMaxMoney(moneyServer) - moneyOffset;
      // ns.printf("Check Money Percent on %s Need %f", moneyServer, moneyPercent)
      let needsGrowth = moneyPercent

      if (!['n00dles'].includes(moneyServer)) {
        // if (['sigma-cosmetics',
        //   'foodnstuff',
        //   'phantasy',
        //   'joesguns',
        //   'max-hardware',
        //   'harakiri-sushi',
        //   'hong-fang-tea',
        //   'nectar-net',].includes(moneyServer)) {
        if (moneyPercent > 0) {
          let inFlight = 0
          for (let i = 0; i < assitingServers.length; i++) {
            if (moneyPercent <= 0) {
              break;
            }
            {
              let assitingServerName = assitingServers.shift();
              assitingServers.push(assitingServerName)
              var assitingServer = ns.getServer(assitingServerName);
            }
            const multiplierNeeded = 1 / (1 - moneyPercent);
            const threadsForMax = ns.growthAnalyze(moneyServer, multiplierNeeded, assitingServer.cpuCores);
            const freeRam = maxRam(assitingServer) - assitingServer.ramUsed;
            const threadsAvailable = Math.floor(freeRam / growRam)

            const threadsUsed = Math.ceil(Math.min(threadsAvailable, threadsForMax))

            if (threadsAvailable / threadsForMax < minCapability) {
              continue;
            }

            // ns.printf("Multiplier Needed: %f Requires %f Available %f Using %f", multiplierNeeded, threadsForMax, threadsAvailable, threadsUsed)
            if (threadsUsed > 0) {
              inFlight++;
              const grant = moneyPercent * (threadsUsed / threadsForMax);
              ns.printf("Asstiting %s with %d from %s to grant %.2f%%", moneyServer, threadsUsed, assitingServer.hostname, grant * 100)
              let pid = ns.exec("base/grow-once.js", assitingServer.hostname, threadsUsed, moneyServer)
              inProgress[moneyServer].push(pid)
              weakenTarget(ns, moneyServer, ns.growthAnalyzeSecurity(threadsUsed, null, assitingServer.cpuCores), assitingServers, inProgress)
              moneyPercent -= grant
            }
          }
          continue servers;
        }
      }
      if (needsGrowth > 0) {
        continue;
      }


      if (['n00dles'].includes(moneyServer)) {
        continue;
      }
      const percentRemovedPerHackThread = ns.hackAnalyze(moneyServer) * ns.hackAnalyzeChance(moneyServer)
      let threadsNeeded = Math.floor(hackLimit / percentRemovedPerHackThread);
      for (let i = 0; i < assitingServers.length; i++) {
        {
          let assitingServerName = assitingServers.shift();
          assitingServers.push(assitingServerName)
          var assitingServer = ns.getServer(assitingServerName);
        }
        const freeRam = maxRam(assitingServer) - assitingServer.ramUsed;
        const threadsAvailable = Math.floor(freeRam / hackRam)

        const threadsUsed = Math.min(threadsAvailable, threadsNeeded)
        if (threadsUsed > 0) {
          ns.printf("Hacking %s with %d from %s", moneyServer, threadsUsed, assitingServer.hostname)
          let pid = ns.exec("base/hack-once.js", assitingServer.hostname, threadsUsed, moneyServer)
          inProgress[moneyServer].push(pid)
          threadsNeeded -= threadsUsed
          weakenTarget(ns, moneyServer, ns.hackAnalyzeSecurity(threadsUsed, moneyServer), assitingServers, inProgress)
          growTarget(ns, moneyServer, percentRemovedPerHackThread * threadsUsed, assitingServers, inProgress)
        }
        if (threadsNeeded == 0) {
          break;
        }
      }
      if (threadsNeeded > 0) {
        ns.printf("No Server Available for Hacking %s... Need %d Thread To maintain Ratio", moneyServer, threadsNeeded);
        continue servers;
      }
      await ns.sleep(100)
    }

    if (!ns.isRunning(xpCyclePid)) {
      let using = 0;
      for (let i = 0; i < assitingServers.length; i++) {
        {
          let assitingServerName = assitingServers.shift();
          assitingServers.push(assitingServerName)
          var assitingServer = ns.getServer(assitingServerName);
        }
        let freeRam = maxRam(assitingServer) - assitingServer.ramUsed;
        // TODO I think this may cause issues
        freeRam *= 0.95; // Give some room so other scripts can always run
        const threadsAvailable = Math.floor(freeRam / weakenRam)
        // const threadsAvailable = Math.floor(freeRam / shareRam)
        if (threadsAvailable > 0) {
          using += threadsAvailable;
          xpCyclePid = ns.exec("base/weaken-once.js", assitingServer.hostname, threadsAvailable, "n00dles")
          // xpCyclePid = ns.exec("base/share-once.js", assitingServer.hostname, threadsAvailable)
        }
      }
      if (using) {
        ns.printf("Spare %f Capacity To Leveling Hack", using);
        await ns.sleep(ns.getWeakenTime("n00dles"));
      } else {
        await ns.sleep(1000);
      }
    } else {
      await ns.sleep(100);
    }
  }
}

/** @param {NS} ns 
 * @param {string[]} servers 
*/
function exportNeededScripts(ns, servers) {
  for (const server of servers) {
    ns.scp([
      "base/grow-once.js",
      "base/weaken-once.js",
      "base/hack-once.js",
      "base/share-once.js"
    ], server, "home")
  }
}

/** @param {Server} server 
*/
function maxRam(server) {
  if (server.hostname == "home") {
    return Math.max(server.maxRam * 0.75, server.maxRam - 100);
  }
  return server.maxRam
}

/** @param {NS} ns 
 * @param {string} target
 * @param {number} amount
 * * @param {string[]} basePool 
*/
function weakenTarget(ns, target, amount, basePool, inProgress) {
  const pool = [...basePool]

  // Since we don't need these to all finish at the exact same time might as well use smallest spaces first.
  // pool.sort((a, b) => ns.getServerMaxRam(a) - ns.getServerMaxRam(b))
  // TODO Re-enable post plan then run stage
  for (let i = 0; i < pool.length; i++) {
    if (amount <= 0)
      break;
    {
      let assitingServerName = pool.shift();
      pool.push(assitingServerName)
      var assitingServer = ns.getServer(assitingServerName);
    }
    const threadsAvailable = Math.floor((maxRam(assitingServer) - assitingServer.ramUsed) / weakenRam)
    if (threadsAvailable == 0) {
      continue;
    }
    const perThreadDecrease = ns.weakenAnalyze(1, assitingServer.cpuCores);
    const threadsNeeded = Math.ceil(amount * 2 / perThreadDecrease); // TODO Make offset here use formula API
    const threadsUsed = Math.max(1, Math.min(threadsNeeded, threadsAvailable));
    if (threadsUsed > 0) {
      // ns.printf("Offset %s with %d from %s to weaken by %f. Available: %d Needed: %d", target, threadsUsed, assitingServer.hostname, perThreadDecrease * threadsUsed, threadsAvailable, threadsNeeded)
      let pid = ns.exec("base/weaken-once.js", assitingServer.hostname, threadsUsed, target)
      inProgress[target].push(pid)
      amount -= perThreadDecrease * threadsUsed
    }
  }

  if (amount > 0) {
    ns.printf("Not Enough Room to Call Weakens for Offset. Leftovers: %f on %s", amount, target)
  }
}

/** @param {NS} ns 
 * @param {string} target
 * @param {number} moneyPercent
 * * @param {string[]} basePool 
*/
function growTarget(ns, moneyServer, moneyPercent, basePool, inProgress) {
  const assitingServers = [...basePool]

  // Since we don't need these to all finish at the exact same time might as well use smallest spaces first.
  // assitingServers.sort((a, b) => ns.getServerMaxRam(a) - ns.getServerMaxRam(b))

  let inFlight = 0
  for (let i = 0; i < assitingServers.length; i++) {
    if (moneyPercent <= 0) {
      break;
    }
    {
      let assitingServerName = assitingServers.shift();
      assitingServers.push(assitingServerName)
      var assitingServer = ns.getServer(assitingServerName);
    }
    const multiplierNeeded = 1 / (1 - moneyPercent);
    const threadsForMax = ns.growthAnalyze(moneyServer, multiplierNeeded, assitingServer.cpuCores); // TODO Use Formula to handle correctly
    const freeRam = maxRam(assitingServer) - assitingServer.ramUsed;
    const threadsAvailable = Math.floor(freeRam / growRam)

    const threadsUsed = Math.ceil(Math.min(threadsAvailable, threadsForMax))
    if (threadsUsed > 0) {
      inFlight++;
      const grant = moneyPercent * (threadsUsed / threadsForMax);
      // ns.printf("Offset Asstiting %s with %d from %s to grant %.2f%%", moneyServer, threadsUsed, assitingServer.hostname, grant * 100)
      let pid = ns.exec("base/grow-once.js", assitingServer.hostname, threadsUsed, moneyServer)
      inProgress[moneyServer].push(pid)
      weakenTarget(ns, moneyServer, ns.growthAnalyzeSecurity(threadsUsed, null, assitingServer.cpuCores), assitingServers, inProgress)
      moneyPercent -= grant
    }
  }
  if (moneyPercent > 0) {
    ns.printf("Not Enough Room to Call Grow for Offset. Leftovers: %f on %s", moneyPercent, moneyServer)
  }
}