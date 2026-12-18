import ECal from 'gi://ECal?version=2.0';
import EDataServer from 'gi://EDataServer?version=1.2';

export function sourceRegistry(cancellable) {
    return call(
        cb => EDataServer.SourceRegistry.new(cancellable, cb),
        result => EDataServer.SourceRegistry.new_finish(result));
}

export function connectClient(source, cancellable) {
    return call(
        cb => ECal.Client.connect(source, ECal.ClientSourceType.EVENTS, 10, cancellable, cb),
        result => ECal.Client.connect_finish(result));
}

export function listComponents(client, query, cancellable) {
    return call(
        cb => client.get_object_list_as_comps(query, cancellable, cb),
        result => client.get_object_list_as_comps_finish(result)[1]);
}

export function refreshClient(client, cancellable) {
    return call(
        cb => client.refresh(cancellable, cb),
        result => client.refresh_finish(result));
}

function call(start, finish) {
    return new Promise((resolve, reject) => {
        start((_source, result) => {
            try {
                resolve(finish(result));
            } catch (e) {
                reject(e);
            }
        });
    });
}
